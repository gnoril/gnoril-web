package handler

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/datatypes"

	"gnoril/data-layer/internal/model"
	"gnoril/data-layer/internal/repository"
	pb "gnoril/data-layer/pkg/api/v1"
)

// DataLayerHandler implements the gRPC DataLayerServiceServer
type DataLayerHandler struct {
	pb.UnimplementedDataLayerServiceServer
	userRepo         repository.UserRepository
	bookRepo         repository.BookRepository
	progressRepo     repository.ReadingProgressRepository
	annotationRepo   repository.AnnotationRepository
	noteRepo         repository.NoteRepository
	chatSessionRepo  repository.ChatSessionRepository
	chatMessageRepo  repository.ChatMessageRepository
	tagUsageRepo     repository.TagUsageRepository
	userSettingsRepo repository.UserSettingsRepository
	jobRepo          repository.JobRepository
}

// NewDataLayerHandler creates a new handler with all repositories
func NewDataLayerHandler(
	userRepo repository.UserRepository,
	bookRepo repository.BookRepository,
	progressRepo repository.ReadingProgressRepository,
	annotationRepo repository.AnnotationRepository,
	noteRepo repository.NoteRepository,
	chatSessionRepo repository.ChatSessionRepository,
	chatMessageRepo repository.ChatMessageRepository,
	tagUsageRepo repository.TagUsageRepository,
	userSettingsRepo repository.UserSettingsRepository,
	jobRepo repository.JobRepository,
) *DataLayerHandler {
	return &DataLayerHandler{
		userRepo:         userRepo,
		bookRepo:         bookRepo,
		progressRepo:     progressRepo,
		annotationRepo:   annotationRepo,
		noteRepo:         noteRepo,
		chatSessionRepo:  chatSessionRepo,
		chatMessageRepo:  chatMessageRepo,
		tagUsageRepo:     tagUsageRepo,
		userSettingsRepo: userSettingsRepo,
		jobRepo:          jobRepo,
	}
}

// --- Users ---

func (h *DataLayerHandler) GetUser(ctx context.Context, req *pb.GetUserRequest) (*pb.User, error) {
	id := req.Id
	if id == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	user, err := h.userRepo.Get(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "user not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to get user: %v", err)
	}

	return userToProto(user), nil
}

func (h *DataLayerHandler) CreateUser(ctx context.Context, req *pb.CreateUserRequest) (*pb.User, error) {
	id := req.Id
	if id == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	// Check if a user with this email already exists before attempting to insert.
	// This handles the case where a social login provider (e.g. Google) creates a
	// new Kratos identity for an email that was previously registered via password.
	if req.Email != "" {
		existing, err := h.userRepo.GetByEmail(ctx, req.Email)
		if err == nil {
			// A user with this email already exists under a different Kratos identity.
			// We must still insert a real row for the new Kratos ID, because all other
			// tables (books, notes, annotations, etc.) have FK constraints on users.id.
			// We copy the existing user's tier and quota, and use a synthetic alias email
			// so the unique+not-null constraint on email is satisfied.
			aliasEmail := id + "@kratos-alias.internal"
			aliasUser := &model.User{
				ID:            id,
				Email:         aliasEmail,
				HomeShard:     existing.HomeShard,
				AllowedTokens: existing.AllowedTokens,
				Tier:          existing.Tier,
			}
			if createErr := h.userRepo.Create(ctx, aliasUser); createErr != nil {
				// Alias row already exists (user is logging in again via social).
				// Fetch the current row from DB so we return live data (e.g. used_tokens).
				if fetched, fetchErr := h.userRepo.Get(ctx, id); fetchErr == nil {
					return userToProto(fetched), nil
				}
				return userToProto(aliasUser), nil
			}
			return userToProto(aliasUser), nil
		}
		if !errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.Internal, "failed to check existing email: %v", err)
		}
		// ErrNotFound: no existing user with this email, proceed to create normally.
	}

	user := &model.User{
		ID:            id,
		Email:         req.Email,
		HomeShard:     req.HomeShard,
		AllowedTokens: 450000, // Default token allowance for new users
	}

	if err := h.userRepo.Create(ctx, user); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create user: %v", err)
	}

	return userToProto(user), nil
}

func (h *DataLayerHandler) UpdateUser(ctx context.Context, req *pb.UpdateUserRequest) (*pb.User, error) {
	id := req.Id
	if id == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	user, err := h.userRepo.Get(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "user not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to get user: %v", err)
	}

	// Check version for optimistic locking
	if user.Version != int(req.CurrentVersion) {
		return nil, status.Errorf(codes.Aborted, "version conflict: expected %d, got %d", user.Version, req.CurrentVersion)
	}

	// Apply updates
	if req.PreferredLanguage != nil {
		user.PreferredLanguage = *req.PreferredLanguage
	}
	if req.Tier != nil {
		user.Tier = *req.Tier
	}

	if err := h.userRepo.Update(ctx, user); err != nil {
		if errors.Is(err, repository.ErrVersionConflict) {
			return nil, status.Errorf(codes.Aborted, "version conflict")
		}
		return nil, status.Errorf(codes.Internal, "failed to update user: %v", err)
	}

	return userToProto(user), nil
}

func (h *DataLayerHandler) AddUserTokens(ctx context.Context, req *pb.AddUserTokensRequest) (*pb.User, error) {
	id := req.Id
	if id == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	// Add tokens to user's used_tokens
	if err := h.userRepo.AddTokens(ctx, id, req.Tokens); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "user not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to add tokens: %v", err)
	}

	// Fetch updated user to return
	user, err := h.userRepo.Get(ctx, id)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to get user after token update: %v", err)
	}

	return userToProto(user), nil
}

// --- Books ---

func (h *DataLayerHandler) GetBook(ctx context.Context, req *pb.GetBookRequest) (*pb.Book, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}

	book, err := h.bookRepo.Get(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "book not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to get book: %v", err)
	}

	return bookToProto(book), nil
}

func (h *DataLayerHandler) GetBookTOC(ctx context.Context, req *pb.GetBookTOCRequest) (*pb.GetBookTOCResponse, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}

	book, err := h.bookRepo.Get(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "book not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to get book: %v", err)
	}

	return &pb.GetBookTOCResponse{
		TocJson: book.TocJSON,
	}, nil
}

func (h *DataLayerHandler) ListBooks(ctx context.Context, req *pb.ListBooksRequest) (*pb.ListBooksResponse, error) {
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	filter := repository.BookFilter{
		UserID:         userID,
		TitleContains:  req.TitleContains,
		AuthorContains: req.AuthorContains,
		FileType:       req.FileType,
		PageSize:       int(req.PageSize),
		PageToken:      req.PageToken,
	}

	books, nextToken, err := h.bookRepo.List(ctx, filter)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list books: %v", err)
	}

	pbBooks := make([]*pb.Book, len(books))
	for i, book := range books {
		pbBooks[i] = bookToProto(book)
	}

	return &pb.ListBooksResponse{
		Books:         pbBooks,
		NextPageToken: nextToken,
	}, nil
}

func (h *DataLayerHandler) CreateBook(ctx context.Context, req *pb.CreateBookRequest) (*pb.Book, error) {
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	book := &model.Book{
		UserID:        userID,
		Title:         req.Title,
		Author:        req.Author,
		FileURL:       req.FileUrl,
		FileType:      req.FileType,
		CoverImageURL: req.CoverImageUrl,
		TocJSON:       req.TocJson,
	}

	if err := h.bookRepo.Create(ctx, book); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create book: %v", err)
	}

	return bookToProto(book), nil
}

func (h *DataLayerHandler) DeleteBook(ctx context.Context, req *pb.DeleteBookRequest) (*emptypb.Empty, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}

	if err := h.bookRepo.Delete(ctx, id); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "book not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to delete book: %v", err)
	}

	return &emptypb.Empty{}, nil
}

// --- Reading Progress ---

func (h *DataLayerHandler) GetReadingProgress(ctx context.Context, req *pb.GetReadingProgressRequest) (*pb.ReadingProgress, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	progress, err := h.progressRepo.Get(ctx, bookID, userID)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "reading progress not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to get reading progress: %v", err)
	}

	return progressToProto(progress), nil
}

func (h *DataLayerHandler) UpdateReadingProgress(ctx context.Context, req *pb.UpdateReadingProgressRequest) (*pb.ReadingProgress, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	progress := &model.ReadingProgress{
		BookID:          bookID,
		UserID:          userID,
		CurrentCFI:      req.CurrentCfi,
		ProgressPercent: int(req.ProgressPercent),
		Scale:           req.Scale,
	}

	if req.RsvpProgressJson != nil {
		progress.RsvpProgress = datatypes.JSON(*req.RsvpProgressJson)
	}

	if err := h.progressRepo.Upsert(ctx, progress); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to update reading progress: %v", err)
	}

	return progressToProto(progress), nil
}

// ... (skipping CreateAnnotation, ListAnnotations, CreateNote, ListNotes, UpdateNote, DeleteNote, CreateChatSession, ListChatSessions, UpdateChatSession, CreateChatMessage, ListChatMessages, UpdateTagUsage, ListTopTags, GetUserSettings, UpdateUserSettings, CreateProcessingJob, GetProcessingJob, UpdateProcessingJobStatus, ListProcessingJobs, userToProto, bookToProto)

// --- Annotations ---

func (h *DataLayerHandler) CreateAnnotation(ctx context.Context, req *pb.CreateAnnotationRequest) (*pb.Annotation, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	annotation := &model.Annotation{
		BookID:   bookID,
		UserID:   userID,
		CFIRange: req.CfiRange,
		Type:     req.Type,
		Color:    req.Color,
		Text:     req.Text,
		Note:     req.Note,
		Rects:    req.RectsJson,
	}

	if annotation.Rects == "" {
		annotation.Rects = "[]"
	}

	if err := h.annotationRepo.Create(ctx, annotation); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create annotation: %v", err)
	}

	return annotationToProto(annotation), nil
}

func (h *DataLayerHandler) ListAnnotations(ctx context.Context, req *pb.ListAnnotationsRequest) (*pb.ListAnnotationsResponse, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	filter := repository.AnnotationFilter{
		BookID:    bookID,
		UserID:    userID,
		Type:      req.Type,
		Color:     req.Color,
		PageSize:  int(req.PageSize),
		PageToken: req.PageToken,
	}

	annotations, nextToken, err := h.annotationRepo.List(ctx, filter)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list annotations: %v", err)
	}

	pbAnnotations := make([]*pb.Annotation, len(annotations))
	for i, a := range annotations {
		pbAnnotations[i] = annotationToProto(a)
	}

	return &pb.ListAnnotationsResponse{
		Annotations:   pbAnnotations,
		NextPageToken: nextToken,
	}, nil
}

func (h *DataLayerHandler) DeleteAnnotation(ctx context.Context, req *pb.DeleteAnnotationRequest) (*emptypb.Empty, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid annotation ID: %v", err)
	}

	if err := h.annotationRepo.Delete(ctx, id); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to delete annotation: %v", err)
	}

	return &emptypb.Empty{}, nil
}

// --- Notes ---

func (h *DataLayerHandler) CreateNote(ctx context.Context, req *pb.CreateNoteRequest) (*pb.Note, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	note := &model.Note{
		BookID:  bookID,
		UserID:  userID,
		Title:   req.Title,
		Content: req.Content,
	}

	if err := h.noteRepo.Create(ctx, note); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create note: %v", err)
	}

	return noteToProto(note), nil
}

func (h *DataLayerHandler) GetNote(ctx context.Context, req *pb.GetNoteRequest) (*pb.Note, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid note ID: %v", err)
	}

	note, err := h.noteRepo.Get(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "note not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to get note: %v", err)
	}

	return noteToProto(note), nil
}

func (h *DataLayerHandler) ListNotes(ctx context.Context, req *pb.ListNotesRequest) (*pb.ListNotesResponse, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	filter := repository.NoteFilter{
		BookID:        bookID,
		UserID:        userID,
		TitleContains: req.TitleContains,
		PageSize:      int(req.PageSize),
		PageToken:     req.PageToken,
	}

	notes, nextToken, err := h.noteRepo.List(ctx, filter)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list notes: %v", err)
	}

	pbNotes := make([]*pb.Note, len(notes))
	for i, n := range notes {
		pbNotes[i] = noteToProto(n)
	}

	return &pb.ListNotesResponse{
		Notes:         pbNotes,
		NextPageToken: nextToken,
	}, nil
}

func (h *DataLayerHandler) UpdateNote(ctx context.Context, req *pb.UpdateNoteRequest) (*pb.Note, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid note ID: %v", err)
	}

	note, err := h.noteRepo.Get(ctx, id)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, status.Errorf(codes.NotFound, "note not found")
		}
		return nil, status.Errorf(codes.Internal, "failed to get note: %v", err)
	}

	note.Title = req.Title
	note.Content = req.Content

	if err := h.noteRepo.Update(ctx, note); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to update note: %v", err)
	}

	return noteToProto(note), nil
}

func (h *DataLayerHandler) DeleteNote(ctx context.Context, req *pb.DeleteNoteRequest) (*emptypb.Empty, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid note ID: %v", err)
	}

	if err := h.noteRepo.Delete(ctx, id); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to delete note: %v", err)
	}

	return &emptypb.Empty{}, nil
}

// --- Chat ---

func (h *DataLayerHandler) CreateChatSession(ctx context.Context, req *pb.CreateChatSessionRequest) (*pb.ChatSession, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	session := &model.ChatSession{
		BookID: bookID,
		UserID: userID,
		Title:  req.Title,
	}

	if err := h.chatSessionRepo.Create(ctx, session); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create chat session: %v", err)
	}

	return chatSessionToProto(session), nil
}

func (h *DataLayerHandler) ListChatSessions(ctx context.Context, req *pb.ListChatSessionsRequest) (*pb.ListChatSessionsResponse, error) {
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	filter := repository.ChatSessionFilter{
		BookID:        bookID,
		UserID:        userID,
		TitleContains: req.TitleContains,
		PageSize:      int(req.PageSize),
		PageToken:     req.PageToken,
	}

	sessions, nextToken, err := h.chatSessionRepo.List(ctx, filter)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list chat sessions: %v", err)
	}

	pbSessions := make([]*pb.ChatSession, len(sessions))
	for i, s := range sessions {
		pbSessions[i] = chatSessionToProto(s)
	}

	return &pb.ListChatSessionsResponse{
		Sessions:      pbSessions,
		NextPageToken: nextToken,
	}, nil
}

func (h *DataLayerHandler) UpdateChatSession(ctx context.Context, req *pb.UpdateChatSessionRequest) (*pb.ChatSession, error) {
	id, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid session ID: %v", err)
	}

	session, err := h.chatSessionRepo.Update(ctx, id, req.Title)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to update chat session: %v", err)
	}

	return chatSessionToProto(session), nil
}

func (h *DataLayerHandler) CreateChatMessage(ctx context.Context, req *pb.CreateChatMessageRequest) (*pb.ChatMessage, error) {
	sessionID, err := uuid.Parse(req.SessionId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid session ID: %v", err)
	}

	message := &model.ChatMessage{
		SessionID: sessionID,
		Role:      req.Role,
		Content:   req.Content,
		RefsJSON:  req.RefsJson,
	}

	if err := h.chatMessageRepo.Create(ctx, message); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create chat message: %v", err)
	}

	return chatMessageToProto(message), nil
}

func (h *DataLayerHandler) ListChatMessages(ctx context.Context, req *pb.ListChatMessagesRequest) (*pb.ListChatMessagesResponse, error) {
	sessionID, err := uuid.Parse(req.SessionId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid session ID: %v", err)
	}

	filter := repository.ChatMessageFilter{
		SessionID: sessionID,
		PageSize:  int(req.PageSize),
		PageToken: req.PageToken,
	}

	messages, nextToken, err := h.chatMessageRepo.List(ctx, filter)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list chat messages: %v", err)
	}

	pbMessages := make([]*pb.ChatMessage, len(messages))
	for i, m := range messages {
		pbMessages[i] = chatMessageToProto(m)
	}

	return &pb.ListChatMessagesResponse{
		Messages:      pbMessages,
		NextPageToken: nextToken,
	}, nil
}

// --- Tags ---

func (h *DataLayerHandler) UpdateTagUsage(ctx context.Context, req *pb.UpdateTagUsageRequest) (*pb.TagUsage, error) {
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}

	if err := h.tagUsageRepo.Increment(ctx, userID, bookID, req.Tag); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to update tag usage: %v", err)
	}

	return &pb.TagUsage{
		UserId: req.UserId,
		BookId: req.BookId,
		Tag:    req.Tag,
	}, nil
}

func (h *DataLayerHandler) ListTopTags(ctx context.Context, req *pb.ListTopTagsRequest) (*pb.ListTopTagsResponse, error) {
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}
	bookID, err := uuid.Parse(req.BookId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid book ID: %v", err)
	}

	limit := int(req.Limit)
	if limit <= 0 || limit > 50 {
		limit = 10
	}

	tags, err := h.tagUsageRepo.ListTop(ctx, userID, bookID, limit)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list top tags: %v", err)
	}

	pbTags := make([]*pb.TagUsage, len(tags))
	for i, t := range tags {
		pbTags[i] = &pb.TagUsage{
			UserId: t.UserID,
			BookId: t.BookID.String(),
			Tag:    t.Tag,
			Count:  int32(t.Count),
		}
	}

	return &pb.ListTopTagsResponse{Tags: pbTags}, nil
}

// --- User Settings ---

func (h *DataLayerHandler) GetUserSettings(ctx context.Context, req *pb.GetUserSettingsRequest) (*pb.UserSettings, error) {
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	settings, err := h.userSettingsRepo.Get(ctx, userID)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			// Return defaults if not found
			return &pb.UserSettings{
				UserId:           req.UserId,
				Theme:            "light",
				SidebarCollapsed: false,
				Version:          1,
			}, nil
		}
		return nil, status.Errorf(codes.Internal, "failed to get user settings: %v", err)
	}

	return userSettingsToProto(settings), nil
}

func (h *DataLayerHandler) UpdateUserSettings(ctx context.Context, req *pb.UpdateUserSettingsRequest) (*pb.UserSettings, error) {
	userID := req.UserId
	if userID == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	settings := &model.UserSettings{
		UserID:           userID,
		Theme:            req.Theme,
		ReaderConfigJSON: req.ReaderConfigJson,
		Version:          int(req.CurrentVersion) + 1,
	}
	if req.SidebarCollapsed != nil {
		settings.SidebarCollapsed = *req.SidebarCollapsed
	}

	if err := h.userSettingsRepo.Upsert(ctx, settings); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to update user settings: %v", err)
	}

	return userSettingsToProto(settings), nil
}

// --- Processing Jobs ---

func (h *DataLayerHandler) CreateProcessingJob(ctx context.Context, req *pb.CreateProcessingJobRequest) (*pb.ProcessingJob, error) {
	if req.UserId == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	job := &model.ProcessingJob{
		UserID:        req.UserId,
		FileURL:       req.FileUrl,
		FileType:      req.FileType,
		Title:         req.Title,
		Author:        req.Author,
		Status:        "pending",
		CoverImageURL: req.CoverImageUrl,
	}

	if _, err := h.jobRepo.CreateJob(job); err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create job: %v", err)
	}

	return jobToProto(job), nil
}

func (h *DataLayerHandler) GetProcessingJob(ctx context.Context, req *pb.GetProcessingJobRequest) (*pb.ProcessingJob, error) {
	if req.Id == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid job ID: empty")
	}

	job, err := h.jobRepo.GetJob(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to get job: %v", err)
	}
	if job == nil {
		return nil, status.Errorf(codes.NotFound, "job not found")
	}

	return jobToProto(job), nil
}

func (h *DataLayerHandler) UpdateProcessingJobStatus(ctx context.Context, req *pb.UpdateProcessingJobStatusRequest) (*pb.ProcessingJob, error) {
	if req.Id == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid job ID: empty")
	}

	var errorMessage string
	if req.ErrorMessage != nil {
		errorMessage = *req.ErrorMessage
	}

	var costBreakdownJSON *string
	if req.CostBreakdownJson != nil {
		costBreakdownJSON = req.CostBreakdownJson
	}

	job, err := h.jobRepo.UpdateJobStatus(req.Id, req.Status, req.BookId, errorMessage, req.TokensUsed, costBreakdownJSON)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to update job: %v", err)
	}

	return jobToProto(job), nil
}

func (h *DataLayerHandler) UpdateProcessingJobProgress(ctx context.Context, req *pb.UpdateProcessingJobProgressRequest) (*pb.ProcessingJob, error) {
	if req.Id == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid job ID: empty")
	}

	job, err := h.jobRepo.UpdateJobProgress(req.Id, req.Stage, req.ProgressPercent, req.Message)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to update job progress: %v", err)
	}

	return jobToProto(job), nil
}

func (h *DataLayerHandler) ListProcessingJobs(ctx context.Context, req *pb.ListProcessingJobsRequest) (*pb.ListProcessingJobsResponse, error) {
	if req.UserId == "" {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user ID: empty")
	}

	jobs, err := h.jobRepo.ListByUser(req.UserId)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list jobs: %v", err)
	}

	pbJobs := make([]*pb.ProcessingJob, len(jobs))
	for i, job := range jobs {
		pbJobs[i] = jobToProto(job)
	}

	return &pb.ListProcessingJobsResponse{Jobs: pbJobs}, nil
}

// --- Converters ---

func userToProto(u *model.User) *pb.User {
	return &pb.User{
		Id:                u.ID,
		Email:             u.Email,
		HomeShard:         u.HomeShard,
		PreferredLanguage: u.PreferredLanguage,
		Tier:              u.Tier,
		UsedTokens:        u.UsedTokens,
		AllowedTokens:     u.AllowedTokens,
		StorageUsedBytes:  u.StorageUsedBytes,
		Version:           int32(u.Version),
		CreatedAt:         timestamppb.New(u.CreatedAt),
		UpdatedAt:         timestamppb.New(u.UpdatedAt),
	}
}

func bookToProto(b *model.Book) *pb.Book {
	pb := &pb.Book{
		Id:            b.ID.String(),
		UserId:        b.UserID,
		Title:         b.Title,
		Author:        b.Author,
		Isbn:          b.ISBN,
		CoverImageUrl: b.CoverImageURL,
		FileUrl:       b.FileURL,
		FileType:      b.FileType,
		TocJson:       b.TocJSON,
		Version:       int32(b.Version),
		CreatedAt:     timestamppb.New(b.CreatedAt),
		UpdatedAt:     timestamppb.New(b.UpdatedAt),
	}
	if b.LastOpenedAt != nil {
		pb.LastOpenedAt = timestamppb.New(*b.LastOpenedAt)
	}
	return pb
}

func progressToProto(p *model.ReadingProgress) *pb.ReadingProgress {
	return &pb.ReadingProgress{
		BookId:           p.BookID.String(),
		UserId:           p.UserID,
		CurrentCfi:       p.CurrentCFI,
		ProgressPercent:  int32(p.ProgressPercent),
		Scale:            p.Scale,
		LastReadAt:       timestamppb.New(p.LastReadAt),
		Version:          int32(p.Version),
		CreatedAt:        timestamppb.New(p.CreatedAt),
		UpdatedAt:        timestamppb.New(p.UpdatedAt),
		RsvpProgressJson: p.RsvpProgress.String(),
	}
}

func annotationToProto(a *model.Annotation) *pb.Annotation {
	return &pb.Annotation{
		Id:           a.ID.String(),
		BookId:       a.BookID.String(),
		UserId:       a.UserID,
		CfiRange:     a.CFIRange,
		Type:         a.Type,
		Style:        a.Style,
		Color:        a.Color,
		Text:         a.Text,
		Note:         a.Note,
		ChapterTitle: a.ChapterTitle,
		RectsJson:    a.Rects,
		Version:      int32(a.Version),
		CreatedAt:    timestamppb.New(a.CreatedAt),
		UpdatedAt:    timestamppb.New(a.UpdatedAt),
	}
}

func noteToProto(n *model.Note) *pb.Note {
	return &pb.Note{
		Id:        n.ID.String(),
		BookId:    n.BookID.String(),
		UserId:    n.UserID,
		Title:     n.Title,
		Content:   n.Content,
		Version:   int32(n.Version),
		CreatedAt: timestamppb.New(n.CreatedAt),
		UpdatedAt: timestamppb.New(n.UpdatedAt),
	}
}

func chatSessionToProto(s *model.ChatSession) *pb.ChatSession {
	return &pb.ChatSession{
		Id:        s.ID.String(),
		BookId:    s.BookID.String(),
		UserId:    s.UserID,
		Title:     s.Title,
		CreatedAt: timestamppb.New(s.CreatedAt),
		UpdatedAt: timestamppb.New(s.UpdatedAt),
	}
}

func chatMessageToProto(m *model.ChatMessage) *pb.ChatMessage {
	return &pb.ChatMessage{
		Id:        m.ID.String(),
		SessionId: m.SessionID.String(),
		Role:      m.Role,
		Content:   m.Content,
		RefsJson:  m.RefsJSON,
		CreatedAt: timestamppb.New(m.CreatedAt),
	}
}

func userSettingsToProto(s *model.UserSettings) *pb.UserSettings {
	return &pb.UserSettings{
		UserId:           s.UserID,
		Theme:            s.Theme,
		SidebarCollapsed: s.SidebarCollapsed,
		ReaderConfigJson: s.ReaderConfigJSON,
		Version:          int32(s.Version),
	}
}

func jobToProto(j *model.ProcessingJob) *pb.ProcessingJob {
	pbJob := &pb.ProcessingJob{
		Id:              j.ID,
		UserId:          j.UserID,
		FileUrl:         j.FileURL,
		FileType:        j.FileType,
		Title:           j.Title,
		Author:          j.Author,
		Status:          j.Status,
		ErrorMessage:    j.ErrorMessage,
		CurrentStage:    j.CurrentStage,
		ProgressPercent: j.ProgressPercent,
		ProgressMessage: j.ProgressMessage,
		CoverImageUrl:   j.CoverImageURL,
		CreatedAt:       timestamppb.New(j.CreatedAt),
		UpdatedAt:       timestamppb.New(j.UpdatedAt),
	}
	if j.BookID != nil {
		pbJob.BookId = *j.BookID
	}
	return pbJob
}
