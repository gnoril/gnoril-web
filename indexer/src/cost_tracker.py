"""
Cost Tracker for LLM API Calls

Tracks input/output tokens and calculates costs per activity during book processing.
"""

import json
import logging
from dataclasses import dataclass, field
from typing import List, Dict, Any

logger = logging.getLogger(__name__)

# Gemini Flash Lite pricing (per 1M tokens)
INPUT_PRICE_PER_MILLION = 0.10   # $0.10 per 1M input tokens
OUTPUT_PRICE_PER_MILLION = 0.40  # $0.40 per 1M output tokens


@dataclass
class ActivityCost:
    """Cost information for a single activity"""
    name: str
    input_tokens: int = 0
    output_tokens: int = 0
    call_count: int = 0
    cost_usd: float = 0.0
    
    def to_dict(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "call_count": self.call_count,
            "cost_usd": round(self.cost_usd, 6)
        }


class CostTracker:
    """
    Accumulates LLM costs across multiple activities during book processing.
    
    Usage:
        tracker = CostTracker()
        tracker.record("chapter_summaries", input_tokens=5000, output_tokens=500)
        tracker.record("chapter_mapping", input_tokens=2000, output_tokens=200)
        breakdown = tracker.get_breakdown()
    """
    
    def __init__(self):
        self.activities: Dict[str, ActivityCost] = {}
    
    def record(self, activity_name: str, input_tokens: int = 0, output_tokens: int = 0):
        """
        Record token usage for an activity.
        
        Args:
            activity_name: Name of the activity (e.g., "chapter_summaries", "token_counting")
            input_tokens: Number of input tokens used
            output_tokens: Number of output tokens generated
        """
        if activity_name not in self.activities:
            self.activities[activity_name] = ActivityCost(name=activity_name)
        
        activity = self.activities[activity_name]
        activity.input_tokens += input_tokens
        activity.output_tokens += output_tokens
        activity.call_count += 1
        
        # Calculate cost for this addition
        input_cost = (input_tokens / 1_000_000) * INPUT_PRICE_PER_MILLION
        output_cost = (output_tokens / 1_000_000) * OUTPUT_PRICE_PER_MILLION
        activity.cost_usd += input_cost + output_cost
        
        logger.debug(f"Recorded {activity_name}: +{input_tokens} input, +{output_tokens} output")
    
    def record_from_response(self, activity_name: str, response):
        """
        Record token usage from a Gemini API response object.
        
        Args:
            activity_name: Name of the activity
            response: Gemini response object with usage_metadata
        """
        try:
            if hasattr(response, 'usage_metadata'):
                meta = response.usage_metadata
                input_tokens = getattr(meta, 'prompt_token_count', 0) or 0
                output_tokens = getattr(meta, 'candidates_token_count', 0) or 0
                self.record(activity_name, input_tokens, output_tokens)
            else:
                logger.warning(f"Response for {activity_name} has no usage_metadata")
        except Exception as e:
            logger.error(f"Failed to extract usage from response: {e}")
    
    def get_total_cost(self) -> float:
        """Get total cost across all activities in USD"""
        return sum(a.cost_usd for a in self.activities.values())
    
    def get_total_tokens(self) -> tuple:
        """Get total (input_tokens, output_tokens) across all activities"""
        total_input = sum(a.input_tokens for a in self.activities.values())
        total_output = sum(a.output_tokens for a in self.activities.values())
        return total_input, total_output
    
    def get_breakdown(self) -> Dict[str, Any]:
        """
        Get the full cost breakdown as a dictionary.
        
        Returns:
            Dict with total_cost_usd, total_input_tokens, total_output_tokens, and activities list
        """
        total_input, total_output = self.get_total_tokens()
        return {
            "total_cost_usd": round(self.get_total_cost(), 6),
            "total_input_tokens": total_input,
            "total_output_tokens": total_output,
            "activities": [a.to_dict() for a in self.activities.values()]
        }
    
    def to_json(self) -> str:
        """Serialize the cost breakdown to JSON string"""
        return json.dumps(self.get_breakdown())
    
    def __str__(self) -> str:
        total_input, total_output = self.get_total_tokens()
        return f"CostTracker(activities={len(self.activities)}, input={total_input}, output={total_output}, cost=${self.get_total_cost():.4f})"
