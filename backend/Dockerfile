FROM php:8.3-cli-bookworm

COPY requirements-voice.txt /tmp/requirements-voice.txt

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libcurl4-openssl-dev libonig-dev python3 python3-pip \
    && docker-php-ext-install -j"$(nproc)" pdo_mysql mbstring curl \
    && pip3 install --no-cache-dir --break-system-packages -r /tmp/requirements-voice.txt \
    && rm -rf /var/lib/apt/lists/* /tmp/requirements-voice.txt

# Keep the model inside the image: production recognition never downloads a
# model during a user's request and does not require a Hugging Face token.
RUN python3 -c "from huggingface_hub import snapshot_download; snapshot_download(repo_id='Systran/faster-whisper-tiny', local_dir='/opt/whisper/tiny', allow_patterns=['config.json','preprocessor_config.json','model.bin','tokenizer.json','vocabulary.*'])"

WORKDIR /srv/backend
COPY . /srv/backend
COPY docker-entrypoint.sh /usr/local/bin/puffsqueeze-entrypoint

RUN printf 'expose_php=Off\ndisplay_errors=Off\nlog_errors=On\npost_max_size=12M\nupload_max_filesize=8M\n' > /usr/local/etc/php/conf.d/puffsqueeze.ini

ENV VOICE_PYTHON=/usr/bin/python3
ENV TRANSCRIPTION_PROVIDER=whisper
ENV TRANSCRIPTION_FALLBACK=none
ENV VOICE_WHISPER_MODEL=/opt/whisper/tiny
ENV VOICE_WORKER_TIMEOUT_SECONDS=70

EXPOSE 10000

ENTRYPOINT ["sh", "/usr/local/bin/puffsqueeze-entrypoint"]

# Render supplies PORT. The fallback keeps the image runnable outside Render.
CMD ["sh", "-c", "exec php -S 0.0.0.0:${PORT:-10000} -t /srv/backend /srv/backend/index.php"]
