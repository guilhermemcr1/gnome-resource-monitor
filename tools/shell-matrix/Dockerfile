# GNOME Shell of one Fedora release, only to test the extension (see tools/test-shells.sh).
ARG FEDORA=42
FROM registry.fedoraproject.org/fedora:${FEDORA}
# The image drops every translation but English; without the Shell's own catalog GLib turns off
# the extension's translation too.
RUN rm -f /etc/rpm/macros.image-language-conf
RUN dnf -y install --setopt=install_weak_deps=False \
        gnome-shell gjs libadwaita mesa-dri-drivers mesa-libEGL mesa-libGL dbus-daemon glib2-devel \
        adwaita-icon-theme google-noto-sans-fonts iputils procps-ng unzip gettext glibc-langpack-pt \
        gnome-extensions-app gsettings-desktop-schemas \
    && dnf clean all
RUN useradd -m tester
USER tester
ENV LANG=pt_BR.UTF-8
