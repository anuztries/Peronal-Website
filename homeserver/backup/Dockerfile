# Pull-only backup of the website's data onto the home server.
# Small image: Alpine + git + rclone + curl + jq. No ports are opened.
FROM alpine:3.22
RUN apk add --no-cache git rclone curl jq tzdata ca-certificates
COPY backup.sh /usr/local/bin/backup.sh
COPY loop.sh /usr/local/bin/loop.sh
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/loop.sh \
 && adduser -D -u 1000 backup
USER backup
VOLUME /backup
ENTRYPOINT ["/usr/local/bin/loop.sh"]
