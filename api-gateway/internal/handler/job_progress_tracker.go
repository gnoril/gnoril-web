package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	pb "gnoril/data-layer/pkg/api/v1"
)

// JobProgressTracker tracks active jobs and streams progress updates via SSE
type JobProgressTracker struct {
	dataLayer   *client.DataLayerClient
	mu          sync.Mutex
	tracking    map[string]*trackedJob // jobID -> tracked job info
	subMu       sync.RWMutex
	subscribers map[string]map[chan []byte]struct{} // userID -> set of SSE channels
}

type trackedJob struct {
	JobID       string
	UserID      string
	LastStage   string
	LastPercent int32
	cancel      context.CancelFunc
}

// NewJobProgressTracker creates a new job progress tracker
func NewJobProgressTracker(dataLayer *client.DataLayerClient) *JobProgressTracker {
	return &JobProgressTracker{
		dataLayer:   dataLayer,
		tracking:    make(map[string]*trackedJob),
		subscribers: make(map[string]map[chan []byte]struct{}),
	}
}

// Subscribe registers an SSE listener for a user's job progress updates
func (t *JobProgressTracker) Subscribe(userID string) (chan []byte, func()) {
	ch := make(chan []byte, 32)
	t.subMu.Lock()
	if t.subscribers[userID] == nil {
		t.subscribers[userID] = make(map[chan []byte]struct{})
	}
	t.subscribers[userID][ch] = struct{}{}
	t.subMu.Unlock()

	unsubscribe := func() {
		t.subMu.Lock()
		if subs, ok := t.subscribers[userID]; ok {
			delete(subs, ch)
			if len(subs) == 0 {
				delete(t.subscribers, userID)
			}
		}
		t.subMu.Unlock()
	}
	return ch, unsubscribe
}

// StreamProgress serves Server-Sent Events (SSE) for processing job updates
func (t *JobProgressTracker) StreamProgress(w http.ResponseWriter, r *http.Request) {
	userID := auth.GetUserID(r.Context())
	if userID == "" {
		http.Error(w, `{"error": "unauthorized"}`, http.StatusUnauthorized)
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	ch, unsubscribe := t.Subscribe(userID)
	defer unsubscribe()

	// Send initial comment so client EventSource opens immediately
	fmt.Fprintf(w, ": connected\n\n")
	flusher.Flush()

	keepalive := time.NewTicker(20 * time.Second)
	defer keepalive.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case data := <-ch:
			fmt.Fprintf(w, "event: job_progress\ndata: %s\n\n", data)
			flusher.Flush()
		case <-keepalive.C:
			fmt.Fprintf(w, ": keepalive\n\n")
			flusher.Flush()
		}
	}
}

// TrackJob starts tracking a job's progress and broadcasting updates
func (t *JobProgressTracker) TrackJob(jobID, userID string) {
	t.mu.Lock()
	defer t.mu.Unlock()

	if _, exists := t.tracking[jobID]; exists {
		return
	}

	ctx, cancel := context.WithCancel(context.Background())
	tracked := &trackedJob{
		JobID:       jobID,
		UserID:      userID,
		LastStage:   "",
		LastPercent: 0,
		cancel:      cancel,
	}
	t.tracking[jobID] = tracked

	go t.pollJob(ctx, tracked)
}

// StopTracking stops tracking a job
func (t *JobProgressTracker) StopTracking(jobID string) {
	t.mu.Lock()
	defer t.mu.Unlock()

	if tracked, exists := t.tracking[jobID]; exists {
		tracked.cancel()
		delete(t.tracking, jobID)
	}
}

func (t *JobProgressTracker) pollJob(ctx context.Context, tracked *trackedJob) {
	ticker := time.NewTicker(1500 * time.Millisecond)
	defer ticker.Stop()

	dlClient := pb.NewDataLayerServiceClient(t.dataLayer.GetConnection())

	for {
		select {
		case <-ctx.Done():
			log.Printf("[JobTracker] Stopped tracking job %s", tracked.JobID)
			return
		case <-ticker.C:
			job, err := dlClient.GetProcessingJob(ctx, &pb.GetProcessingJobRequest{Id: tracked.JobID})
			if err != nil {
				log.Printf("[JobTracker] Error getting job %s: %v", tracked.JobID, err)
				continue
			}

			if job.CurrentStage != tracked.LastStage || job.ProgressPercent != tracked.LastPercent || job.Status == "completed" || job.Status == "failed" {
				tracked.LastStage = job.CurrentStage
				tracked.LastPercent = job.ProgressPercent
				t.broadcastProgress(tracked.UserID, job)
			}

			if job.Status == "completed" || job.Status == "failed" {
				log.Printf("[JobTracker] Job %s finished with status: %s", tracked.JobID, job.Status)
				t.StopTracking(tracked.JobID)
				return
			}
		}
	}
}

func (t *JobProgressTracker) broadcastProgress(userID string, job *pb.ProcessingJob) {
	data, err := json.Marshal(job)
	if err != nil {
		log.Printf("[JobTracker] Error marshalling job: %v", err)
		return
	}

	t.subMu.RLock()
	subs := t.subscribers[userID]
	for ch := range subs {
		select {
		case ch <- data:
		default:
			// Drop if client is slow
		}
	}
	t.subMu.RUnlock()

	log.Printf("[JobTracker] SSE progress for job %s: %s %d%%", job.Id, job.CurrentStage, job.ProgressPercent)
}
