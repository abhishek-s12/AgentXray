from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional

class StorageBackend(ABC):
    """
    Abstract interface defining all required database operations for the AgentXray backend service.
    Both SqliteBackend and PostgresBackend must implement this contract.
    """

    @abstractmethod
    def check_health(self) -> bool:
        """Pings the database to verify active connection."""
        pass

    @abstractmethod
    def session_exists(self, session_id: str) -> bool:
        """Checks if a session exists in the events table."""
        pass

    @abstractmethod
    def list_sessions(self, limit: int = 50, offset: int = 0, provider: Optional[str] = None) -> List[Dict[str, Any]]:
        """Lists all sessions with summary statistics."""
        pass

    @abstractmethod
    def get_session_timeline(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns all timeline events for a given session."""
        pass

    @abstractmethod
    def get_session_files(self, session_id: str, sort_by: str = "tokens_cost", order: str = "desc") -> List[Dict[str, Any]]:
        """Returns file relevance metrics sorted by criteria."""
        pass

    @abstractmethod
    def get_session_summary(self, session_id: str) -> Dict[str, Any]:
        """Calculates session summary stats (tokens, costs, wasted context, etc.)."""
        pass

    @abstractmethod
    def insert_events_batch(self, events: List[Dict[str, Any]]) -> Dict[str, List[str]]:
        """Idempotently inserts a batch of events inside a single transaction."""
        pass

    @abstractmethod
    def insert_file_relevance_batch(self, rows: List[Dict[str, Any]]) -> Dict[str, List[str]]:
        """Idempotently inserts a batch of file_relevance records inside a single transaction."""
        pass

    @abstractmethod
    def end_session(self, session_id: str, ended_at: int) -> None:
        """Sets the ended_at timestamp for a session in session_status table."""
        pass

    @abstractmethod
    def get_session_file_relevance_raw(self, session_id: str) -> List[Dict[str, Any]]:
        """Fetches raw relevance metrics rows for optimization computation."""
        pass

    @abstractmethod
    def add_bookmark(self, bookmark_id: str, session_id: str, event_id: str, note: str, created_at: int) -> Dict[str, Any]:
        """Inserts a new event bookmark."""
        pass

    @abstractmethod
    def get_bookmarks(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns all bookmarks associated with a session."""
        pass

    @abstractmethod
    def delete_bookmark(self, bookmark_id: str) -> bool:
        """Deletes a bookmark by ID."""
        pass

    @abstractmethod
    def event_belongs_to_session(self, event_id: str, session_id: str) -> bool:
        """Checks if a given event_id is associated with the session_id."""
        pass

    @abstractmethod
    def get_session_events(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns all events for a session, sorted by timestamp ascending."""
        pass

    @abstractmethod
    def get_session_last_event_at(self, session_id: str) -> Optional[int]:
        """Gets timestamp of last event processed for a session."""
        pass

    @abstractmethod
    def get_waste_findings(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns cached waste findings for a session."""
        pass

    @abstractmethod
    def get_waste_findings_computed_at(self, session_id: str) -> Optional[int]:
        """Gets timestamp when waste findings were last computed."""
        pass

    @abstractmethod
    def save_waste_findings(self, session_id: str, findings: List[Dict[str, Any]], computed_at: int) -> None:
        """Caches computed waste findings for a session."""
        pass

    @abstractmethod
    def add_optimization_plan(
        self,
        plan_id: str,
        session_id: str,
        token_budget: int,
        compress_with_llm: bool,
        plan_json: str,
        estimated_token_savings: int,
        estimated_cost_savings_usd: float,
        created_at: int
    ) -> Dict[str, Any]:
        """Saves a context optimization plan."""
        pass

    @abstractmethod
    def list_optimization_plans(self, session_id: str) -> List[Dict[str, Any]]:
        """Lists metadata of optimization plans for a session."""
        pass

    @abstractmethod
    def get_optimization_plan(self, plan_id: str) -> Optional[Dict[str, Any]]:
        """Fetches detailed optimization plan by ID."""
        pass

    @abstractmethod
    def get_providers_pricing(self) -> List[Dict[str, Any]]:
        """Fetches active provider model pricing rules."""
        pass

    @abstractmethod
    def get_pricing(self, provider: str, model: Optional[str], timestamp: int) -> Dict[str, Any]:
        """Looks up pricing rule active for a model + provider at a given timestamp."""
        pass

    @abstractmethod
    def get_session_first_prompt_metadata(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Gets the metadata of the first PromptStarted event for a session."""
        pass
