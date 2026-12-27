Task: In the Docker container, create `/opt/venv/` as the 'venv' environment using 'uv', then install the latest Python 3.13+ and 'pip' in the `/opt/venv/bin/` path.

First install the latest 'uv' and 'bun' binaries to the container's `/usr/bin/` folder from source:

- `curl -LsSf https://astral.sh/uv/install.sh | bash` # need to set the target path
- `curl -fsSL https://bun.com/install | bash` # need to set the target path`

You can create /opt/venv/ with the latest Python 3.13+ and pip in a single command using uv venv --seed --python ">=3.13" /opt/venv. [1] (https://docs.astral.sh/uv/concepts/python-versions/), [2] (https://tldr.inbrowser.app/pages/common/uv-venv)

1. Create the Virtual Environment

Because /opt is owned by root on Debian Trixie, run the command with sudo or create the directory and assign ownership to your user first so you don't need sudo for future package installs:
bash
# Create the directory and give your user ownership (recommended)
sudo mkdir -p /opt/venv
sudo chown -R "$USER:$USER" /opt/venv

# Create the venv with the latest Python 3.13+ and install pip
uv venv --seed --python ">=3.13" --prompt venv /opt/venv
Use code with caution.

How the flags work

• /opt/venv. Sets the target directory where /opt/venv/bin/python and /opt/venv/bin/pip are placed.
• --python ">=3.13". Instructs uv to use or automatically download the latest stable Python release matching 3.13 or newer (such as Python 3.14 or 3.15). (Note: Use --python 3.13 instead if you specifically want the latest 3.13.x release rather than 3.14+.)
• --seed. Installs pip into /opt/venv/bin/pip (by default, uv omits pip from new virtual environments).
• --prompt venv. Sets your shell prompt prefix to (venv) when activated. [1] (https://docs.astral.sh/uv/guides/install-python/), [2] (https://pydevtools.com/handbook/how-to/how-to-install-python-with-uv/), [3] (https://github.com/astral-sh/uv/issues/1329), [4] (https://beckysweger.com/2025/01/14/seeding-virtual-environments-with-pip.html), [5] (https://www.golinuxcloud.com/install-latest-python-debian/), [6] (https://docs.astral.sh/uv/concepts/python-versions/), [7] (https://tldr.inbrowser.app/pages/common/uv-venv)

2. Verify the Installation

Check that both binaries exist in /opt/venv/bin/ and point to the expected versions:
bash
/opt/venv/bin/python --version
/opt/venv/bin/pip --version
