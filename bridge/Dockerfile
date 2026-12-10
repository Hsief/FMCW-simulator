FROM python:3.11-slim

WORKDIR /workspace
COPY bridge/ /workspace/bridge/
RUN mkdir -p /workspace/datasets /workspace/outputs

EXPOSE 8765
CMD ["python3", "bridge/bridge_server.py", "--host", "0.0.0.0", "--port", "8765", "--data-dir", "/workspace/datasets"]
