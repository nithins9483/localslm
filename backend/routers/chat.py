"""
Chat Router - Streaming chat with local models via Server-Sent Events.
"""

import json
from typing import Optional

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

router = APIRouter()


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    conversation_id: Optional[str] = None
    model: str
    messages: list[ChatMessage]
    system_prompt: Optional[str] = ""
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    top_p: float = Field(default=0.9, ge=0.0, le=1.0)
    max_tokens: int = Field(default=2048, ge=1, le=8192)
    save: bool = True


class CreateConversationRequest(BaseModel):
    model: str
    title: str = "New Chat"
    system_prompt: str = ""


@router.post("/stream")
async def chat_stream(request: Request, body: ChatRequest):
    """Stream chat completions via SSE."""
    ollama = request.app.state.ollama
    storage = request.app.state.storage

    messages = [{"role": m.role, "content": m.content} for m in body.messages]

    async def event_generator():
        full_response = ""
        final_metrics = {}

        async for chunk in ollama.chat_stream(
            model=body.model,
            messages=messages,
            system_prompt=body.system_prompt,
            temperature=body.temperature,
            top_p=body.top_p,
            max_tokens=body.max_tokens,
        ):
            if "error" in chunk:
                yield f"data: {json.dumps({'error': chunk['error']})}\n\n"
                return

            content = chunk.get("message", {}).get("content", "")
            if content:
                full_response += content
                yield f"data: {json.dumps({'type': 'token', 'content': content})}\n\n"

            if chunk.get("done"):
                final_metrics = chunk.get("_metrics", {})
                yield f"data: {json.dumps({'type': 'done', 'metrics': final_metrics})}\n\n"

        # Persist if requested
        if body.save and body.conversation_id and full_response:
            try:
                # Save assistant message
                storage.add_message(
                    body.conversation_id, "assistant", full_response, final_metrics
                )
                # Save user message (last one)
                if body.messages:
                    last_user = next(
                        (m for m in reversed(body.messages) if m.role == "user"), None
                    )
                    if last_user:
                        storage.add_message(
                            body.conversation_id, "user", last_user.content
                        )
            except Exception as e:
                pass  # Don't fail the response for storage errors

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/conversations")
async def create_conversation(request: Request, body: CreateConversationRequest):
    """Create a new conversation."""
    storage = request.app.state.storage
    conv = storage.create_conversation(
        model=body.model,
        title=body.title,
        system_prompt=body.system_prompt,
    )
    return conv


@router.get("/conversations")
async def list_conversations(request: Request):
    """List all conversations."""
    storage = request.app.state.storage
    return storage.list_conversations()


@router.get("/conversations/{conv_id}")
async def get_conversation(request: Request, conv_id: str):
    """Get a conversation with messages."""
    storage = request.app.state.storage
    conv = storage.get_conversation(conv_id)
    if not conv:
        return {"error": "Not found"}
    messages = storage.get_messages(conv_id)
    return {**conv, "messages": messages}


@router.delete("/conversations/{conv_id}")
async def delete_conversation(request: Request, conv_id: str):
    """Delete a conversation."""
    storage = request.app.state.storage
    storage.delete_conversation(conv_id)
    return {"deleted": True}


@router.get("/conversations/{conv_id}/export")
async def export_conversation(request: Request, conv_id: str):
    """Export conversation as JSON."""
    storage = request.app.state.storage
    data = storage.export_conversation(conv_id)
    return data


@router.post("/conversations/{conv_id}/messages")
async def add_message(request: Request, conv_id: str, body: ChatMessage):
    """Manually add a message to a conversation."""
    storage = request.app.state.storage
    msg = storage.add_message(conv_id, body.role, body.content)
    return msg
