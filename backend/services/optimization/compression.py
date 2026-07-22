import os
import httpx
from typing import List, Dict, Any, Optional
from config import settings

def estimate_compressed_size(original_tokens: int) -> int:
    """
    Computes deterministic estimate of compressed tokens using configuration reduction factor.
    """
    reduction = getattr(settings, "compression_reduction_factor", 0.4)
    return int(original_tokens * (1.0 - reduction))

def compress_file_content_locally(content: str, file_path: str) -> str:
    """
    Simple deterministic heuristic to compress content locally:
    Strips comments and excessive whitespace based on file extension.
    """
    _, ext = os.path.splitext(file_path.lower())
    lines = content.splitlines()
    cleaned = []
    
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        # Strip Python/SQL comments
        if ext in (".py", ".sql") and stripped.startswith("#"):
            continue
        if ext in (".sql") and stripped.startswith("--"):
            continue
        # Strip JS/TS/C/Go comments
        if ext in (".js", ".ts", ".tsx", ".jsx", ".go", ".c", ".cpp", ".java") and (stripped.startswith("//") or stripped.startswith("/*")):
            continue
        cleaned.append(stripped)
        
    return "\n".join(cleaned)

def compress_file_with_llm(file_path: str, content: str) -> str:
    """
    Calls the Anthropic Messages API to summarize the file content.
    Requires ANTHROPIC_API_KEY environment variable.
    """
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        return f"[MOCK LLM SUMMARY] Condensed summary of {file_path} (no ANTHROPIC_API_KEY set)."
        
    try:
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json"
        }
        # Truncate content if extremely long to avoid token limits
        truncated_content = content[:15000]
        data = {
            "model": "claude-3-5-sonnet-20241022",
            "max_tokens": 300,
            "messages": [
                {
                    "role": "user",
                    "content": f"Summarize the following code file concisely so that its API, exports, and core logic are preserved for context inclusion. File: {file_path}\n\nContent:\n{truncated_content}"
                }
            ]
        }
        response = httpx.post("https://api.anthropic.com/v1/messages", headers=headers, json=data, timeout=15.0)
        response.raise_for_status()
        res_json = response.json()
        return res_json["content"][0]["text"]
    except Exception as e:
        return f"[LLM ERROR SUMMARY] Failed to summarize {file_path}: {str(e)}"

def run_compression_stage(
    compressed_files: List[Dict[str, Any]],
    compress_with_llm: bool = False,
    confirm: bool = False,
    mock_files: Optional[Dict[str, str]] = None
) -> List[Dict[str, Any]]:
    """
    Processes the list of compressed files.
    - If compress_with_llm is true and confirm is true, calls LLM for summaries.
    - If compress_with_llm is true but confirm is false, raises an exception to require confirmation.
    - If compress_with_llm is false, runs a local heuristic compression and sets local summary.
    """
    if compress_with_llm and not confirm:
        raise ValueError("LLM compression requires explicit 'confirm=True' due to API cost.")
        
    results = []
    workspace_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    
    for file in compressed_files:
        file_path = file["file_path"]
        original_tokens = file["tokens_cost"]
        
        # 1. Fetch file content
        content = ""
        norm_file_path = file_path.replace("\\", "/")
        if mock_files and file_path in mock_files:
            content = mock_files[file_path]
        elif mock_files and norm_file_path in mock_files:
            content = mock_files[norm_file_path]
        else:
            full_path = os.path.join(workspace_root, file_path)
            if os.path.exists(full_path) and os.path.isfile(full_path):
                try:
                    with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                        content = f.read()
                except Exception:
                    pass

        # 2. Run compression
        summary = None
        if compress_with_llm:
            summary = compress_file_with_llm(file_path, content)
        else:
            # Local heuristic summary: show preview of cleaned code
            if content:
                cleaned = compress_file_content_locally(content, file_path)
                # Show first 150 chars of cleaned code as preview
                summary = cleaned[:200] + ("..." if len(cleaned) > 200 else "")
            else:
                summary = f"Heuristic compression: stripped comments and whitespace (~40% reduction)."
                
        results.append({
            **file,
            "estimated_compressed_tokens": estimate_compressed_size(original_tokens),
            "summary": summary
        })
        
    return results
