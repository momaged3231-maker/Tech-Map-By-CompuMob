# MeshCentral, ready to run on a host that gives it a port and a volume.
#
# Why this exists: the Windows script is fine for a PC that stays on, but it puts the whole setup
# on the person who owns the PC. Here the server is a container: the settings are in this folder,
# versioned with the code, and the only thing that survives a restart is the volume at /data.
#
# The settings that matter, and each one was found by breaking something:
#   allowFraming          TechMap shows MeshCentral inside its own page; without this the browser
#                         refuses to render it in a frame.
#   allowLoginToken       lets TechMap sign a person in without a second login form.
#   sessionsamesite none  without it the session cookie is not sent from inside a cross-site
#                         iframe, and the window fails with "Unable to perform authentication".
#   cert with a dot       MeshCentral calls itself "LAN mode" when the certificate name has no
#                         dot, and an agent refuses to connect to a LAN-mode server.
#   no certurl            an empty certurl makes a fresh server crash while generating its
#                         certificates - that is exactly what stopped the Windows install.
FROM node:24-alpine

RUN apk add --no-cache tzdata \
 && npm install -g meshcentral@1.1.51 \
 && npm cache clean --force

COPY config.json /opt/meshcentral-config/config.json
COPY entrypoint.sh /usr/local/bin/meshcentral-start
RUN chmod +x /usr/local/bin/meshcentral-start

# The data volume: config, database, certificates and agent builds all live here.
ENV MESHCENTRAL_DATA=/data
VOLUME ["/data"]

EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/meshcentral-start"]
