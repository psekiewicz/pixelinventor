FROM nginx:stable-alpine

COPY docker/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY website/ /usr/share/nginx/html/

# Files readable, directories traversable; nothing executable.
RUN find /usr/share/nginx/html -type d -exec chmod 755 {} + \
 && find /usr/share/nginx/html -type f -exec chmod 644 {} + \
 && nginx -t

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
