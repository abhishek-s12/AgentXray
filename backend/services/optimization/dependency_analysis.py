import os
import re
from typing import List, Dict, Any, Optional

def resolve_relative_import(base_file: str, import_path: str) -> str:
    """
    Resolves relative path import_path (e.g. "../utils") relative to base_file (e.g. "src/components/Table.tsx")
    """
    base_dir = os.path.dirname(base_file)
    joined = os.path.join(base_dir, import_path)
    # Normalize path separator to forward slash for consistency
    normalized = os.path.normpath(joined).replace("\\", "/")
    return normalized

def detect_cycles(nodes: List[str], edges: List[Dict[str, str]]) -> List[str]:
    """
    Detects cycles in a directed graph.
    Returns a list of warning strings, e.g. "Cycle detected: A -> B -> A"
    """
    adj = {node: [] for node in nodes}
    for edge in edges:
        f = edge["from"]
        t = edge["to"]
        if f in adj and t in adj:
            adj[f].append(t)

    visited = {}  # node -> state (0=unvisited, 1=visiting, 2=visited)
    warnings = []

    def dfs(node: str, path: List[str]):
        visited[node] = 1
        path.append(node)
        for neighbor in adj[node]:
            if visited.get(neighbor, 0) == 1:
                # Cycle detected
                try:
                    idx = path.index(neighbor)
                    cycle_path = path[idx:] + [neighbor]
                    warnings.append(f"Cycle detected: {' -> '.join(cycle_path)}")
                except ValueError:
                    pass
            elif visited.get(neighbor, 0) == 0:
                dfs(neighbor, path)
        path.pop()
        visited[node] = 2

    for node in nodes:
        if visited.get(node, 0) == 0:
            dfs(node, [])

    return warnings

def analyze_dependencies(file_paths: List[str], mock_files: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    """
    Parses import statements from a list of files to construct a dependency graph.
    Returns: { "edges": [{"from": str, "to": str}], "warnings": List[str] }
    """
    edges = []
    normalized_paths = [p.replace("\\", "/") for p in file_paths]
    path_set = set(normalized_paths)

    for file_path in file_paths:
        norm_file_path = file_path.replace("\\", "/")
        content = None

        # 1. Try mock files first
        if mock_files and file_path in mock_files:
            content = mock_files[file_path]
        elif mock_files and norm_file_path in mock_files:
            content = mock_files[norm_file_path]
        else:
            # 2. Try loading from physical file relative to the project workspace
            # __file__ is under backend/services/optimization/dependency_analysis.py
            # 3 levels up is e:/AgentXray/
            workspace_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
            full_path = os.path.join(workspace_root, file_path)
            if os.path.exists(full_path) and os.path.isfile(full_path):
                try:
                    with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                        content = f.read()
                except Exception:
                    pass

        if not content:
            continue

        # Regex patterns for Python and Javascript/Typescript imports
        # Python: import x, y, z OR from x import y
        py_import_pattern = re.compile(r"^\s*import\s+([a-zA-Z0-9_\-\.]+)")
        py_from_pattern = re.compile(r"^\s*from\s+([a-zA-Z0-9_\-\.]+)\s+import")

        # JS/TS: import ... from "path" OR require("path")
        js_import_pattern = re.compile(r"import\s+.*\s+from\s+['\"]([^'\"]+)['\"]")
        js_require_pattern = re.compile(r"require\s*\(\s*['\"]([^'\"]+)['\"]\s*\)")

        for line in content.splitlines():
            # Check Python imports
            py_imp_match = py_import_pattern.match(line)
            py_from_match = py_from_pattern.match(line)
            
            # Check JS/TS imports
            js_imp_match = js_import_pattern.search(line)
            js_req_match = js_require_pattern.search(line)

            imported_modules = []
            if py_imp_match:
                imported_modules.append((py_imp_match.group(1), False))
            if py_from_match:
                imported_modules.append((py_from_match.group(1), False))
            if js_imp_match:
                imported_modules.append((js_imp_match.group(1), True))
            if js_req_match:
                imported_modules.append((js_req_match.group(1), True))

            for imp_path, is_js in imported_modules:
                # Handle relative imports (mostly in JS/TS, but could be Python relative as well)
                if imp_path.startswith(".") or imp_path.startswith(".."):
                    resolved = resolve_relative_import(norm_file_path, imp_path)
                    
                    # Try possible file extensions for JS/TS/Python
                    candidates = [resolved]
                    if is_js:
                        candidates.extend([
                            f"{resolved}.ts", f"{resolved}.tsx", f"{resolved}.js", f"{resolved}.jsx",
                            f"{resolved}/index.ts", f"{resolved}/index.tsx", f"{resolved}/index.js"
                        ])
                    else:
                        candidates.extend([f"{resolved}.py", f"{resolved}/__init__.py"])

                    for candidate in candidates:
                        if candidate in path_set and candidate != norm_file_path:
                            edge = {"from": norm_file_path, "to": candidate}
                            if edge not in edges:
                                edges.append(edge)
                            break
                else:
                    # Absolute module name (e.g. "db" or "services.scoring" or "utils")
                    # Replace dots with slashes for Python subpackages
                    norm_imp = imp_path.replace(".", "/")
                    
                    # Check if any path in the session files ends with this module name
                    for path in normalized_paths:
                        if path == norm_file_path:
                            continue
                        
                        # Strip extension to match base module
                        base_path, _ = os.path.splitext(path)
                        if base_path.endswith(norm_imp):
                            edge = {"from": norm_file_path, "to": path}
                            if edge not in edges:
                                edges.append(edge)
                            break

    warnings = detect_cycles(normalized_paths, edges)
    return {"edges": edges, "warnings": warnings}
