# OpenFGA with its tables brought up to date first. The official image has no shell, so this takes its program.
FROM openfga/openfga:v1.23.1 AS openfga

FROM alpine:3.23
COPY --from=openfga /openfga /usr/local/bin/openfga
COPY start.sh /start.sh
USER nobody
CMD ["sh", "/start.sh"]
