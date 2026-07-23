from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from db import StorageBackend, get_repository, SessionNotFoundError
from services.export import stream_session_export

router = APIRouter(prefix="/sessions", tags=["export"])

@router.get("/{session_id}/export")
async def export_session(
    session_id: str,
    format: str = Query(default="json"),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Exports all session records (metadata, events, file_relevance, bookmarks)
    as a streamed response using the appropriate format exporter plugin.
    """
    from plugins.registry import plugin_registry
    import logging
    import time
    from plugins.interfaces.exporter import FullSessionExport

    logger = logging.getLogger("agentxray.export")

    exporter = plugin_registry.exporters.get(format.lower())
    if not exporter:
        raise HTTPException(
            status_code=400,
            detail=f"ValidationError: Unsupported export format: '{format}'."
        )

    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    try:
        # Load all session data
        summary = repo.get_session_summary(session_id)
        events = repo.get_session_events(session_id)
        file_relevance = repo.get_session_file_relevance_raw(session_id)
        bookmarks = repo.get_bookmarks(session_id)

        session_data = FullSessionExport(
            session_id=session_id,
            exported_at=int(time.time() * 1000),
            summary=summary,
            events=events,
            file_relevance=file_relevance,
            bookmarks=bookmarks
        )

        # Get the exporter async generator
        gen = exporter.export(session_data)

        # Advance generator by one step to catch early initialization/run errors before headers are sent
        first_chunk_retrieved = False
        first_chunk = None
        try:
            first_chunk = await gen.__anext__()
            first_chunk_retrieved = True
        except StopAsyncIteration:
            pass
        except Exception as e:
            logger.error(f"Exporter failed immediately during initialization: {e}", exc_info=True)
            raise RuntimeError(f"Failed to stream session export: {str(e)}")

        async def safe_generator():
            try:
                if first_chunk_retrieved:
                    yield first_chunk
                async for chunk in gen:
                    yield chunk
            except Exception as e:
                logger.error(f"Error during export formatting in '{format}': {e}", exc_info=True)
                raise

        headers = {
            "Content-Disposition": f'attachment; filename="agentxray-{session_id}.{format}"'
        }
        return StreamingResponse(
            safe_generator(),
            media_type=exporter.content_type,
            headers=headers
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Exporter error: {e}", exc_info=True)
        raise RuntimeError(f"Failed to stream session export: {str(e)}")



