FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    iproute2 \
    iputils-ping \
    arp-scan \
    nmap \
    tcpdump \
    dnsutils \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/netscope

COPY app/requirements.txt /opt/netscope/requirements.txt
RUN pip install --no-cache-dir -r /opt/netscope/requirements.txt

COPY app /opt/netscope/app

VOLUME ["/data"]

CMD ["sh", "-c", "exec python -m uvicorn app.main:app --host 0.0.0.0 --port ${WEB_PORT:-3001} --no-access-log"]
