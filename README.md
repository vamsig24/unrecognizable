# Unrecognizable (Google Sheets version)

Break goals into milestones and tasks, and see what to do today. It runs on your own computer with Docker, on Windows, macOS or Linux. Your goals stay in your browser and, if you sign in, in a Google Sheet in your own Drive. It's free, and it starts empty.

This is the `main` branch. To save to files on your computer instead, without Google, see [Two versions](#two-versions).

**New here?** Follow the three steps below, then read the [user guide (PDF)](docs/Unrecognizable-User-Guide.pdf) to see how each screen works.

1. [Install Docker](#1-install-docker)
2. [Start the app](#2-start-the-app)
3. [Connect Google Sheets](#3-connect-google-sheets-optional) (optional)

## Two versions

Both have the same screens and features, and they can run side by side. Only where your goals are saved is different.

| | Google Sheets version | Local files version |
| --- | --- | --- |
| Goals are saved in | Your browser and, if you sign in, your own Google Sheet | A JSON file on your computer |
| Choose it if you want | The same goals on more than one computer | No account or setup, and files you can open and edit |
| Address | <http://localhost:5173> | <http://localhost:5175> |
| Branch | [`main`](https://github.com/vamsig24/unrecognizable/tree/main) | [`local-json`](https://github.com/vamsig24/unrecognizable/tree/local-json) |
| Install steps | [README](https://github.com/vamsig24/unrecognizable/blob/main/README.md) | [README](https://github.com/vamsig24/unrecognizable/blob/local-json/README.md) |
| How to use it | [User guide (PDF)](https://github.com/vamsig24/unrecognizable/blob/main/docs/Unrecognizable-User-Guide.pdf) | [User guide (PDF)](https://github.com/vamsig24/unrecognizable/blob/local-json/docs/Unrecognizable-User-Guide.pdf) |

## 1. Install Docker

Docker runs the app without you having to install anything else. Docker Desktop is free for personal use, education and small businesses ([Docker's terms](https://docs.docker.com/subscription/desktop-license/)).

### Windows

You need 64-bit Windows 11 (23H2 or later) or Windows 10 (22H2), and at least 8 GB of memory. Docker names Pro, Enterprise and Education as its supported editions. It says Home can run Linux containers, which is the only kind this app uses.

1. Right-click **Start**, open **Terminal (Admin)** or **PowerShell (Admin)**, and run this. Restart if it asks you to.

   ```powershell
   wsl --install
   ```

   If it says WSL is already installed, run `wsl --update` instead.
2. Download the installer from [Install Docker Desktop on Windows](https://docs.docker.com/desktop/setup/install/windows-install/). Most PCs need the **x86_64** version.
3. Run **Docker Desktop Installer.exe** and keep **Use WSL 2 instead of Hyper-V** selected if you see it.
4. Open **Docker Desktop** from the Start menu, accept the agreement, and wait until it says the engine is running.

### macOS

You need one of the three most recent major versions of macOS, and at least 4 GB of memory.

1. Choose **Apple menu › About This Mac** to see which chip you have.
2. Download Docker Desktop for **Apple silicon** (M1 or later) or **Intel** from [Install Docker Desktop on Mac](https://docs.docker.com/desktop/setup/install/mac-install/).
3. Open **Docker.dmg** and drag Docker to **Applications**.
4. Open **Docker** from Applications, accept the agreement, and wait until it says the engine is running.

### Linux

These steps are for Ubuntu. For Debian, Fedora and others, follow [Docker's page for your system](https://docs.docker.com/engine/install/), then come back to step 3.

1. Add Docker's software source:

   ```bash
   sudo apt update
   sudo apt install ca-certificates curl
   sudo install -m 0755 -d /etc/apt/keyrings
   sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
   sudo chmod a+r /etc/apt/keyrings/docker.asc

   sudo tee /etc/apt/sources.list.d/docker.sources <<END
   Types: deb
   URIs: https://download.docker.com/linux/ubuntu
   Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
   Components: stable
   Architectures: $(dpkg --print-architecture)
   Signed-By: /etc/apt/keyrings/docker.asc
   END

   sudo apt update
   ```

2. Install Docker:

   ```bash
   sudo apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   ```

3. Let your account use Docker without `sudo`, then log out and back in. This gives your account administrator-level control through Docker, so skip it on a shared computer and put `sudo` before the `docker` commands instead.

   ```bash
   sudo usermod -aG docker $USER
   ```

### Check that it works

On any system, open a terminal and run:

```bash
docker compose version
```

You should see a version number.

## 2. Start the app

These commands are the same on Windows, macOS and Linux.

1. Get the project folder. On its [GitHub page](https://github.com/vamsig24/unrecognizable), choose **Code › Download ZIP** and unzip it. If you use Git, you can run this instead:

   ```bash
   git clone https://github.com/vamsig24/unrecognizable.git
   ```

2. Open a terminal in the folder that contains `docker-compose.yml`:
   - **Windows:** open the folder in File Explorer, right-click an empty area and choose **Open in Terminal**. On Windows 10, type `powershell` in the address bar and press Enter.
   - **macOS and Linux:** type `cd`, a space, then drag the folder onto the terminal window and press Enter.
3. Start it. The first time needs an internet connection and can take a few minutes.

   ```bash
   docker compose up -d
   ```

4. Open <http://localhost:5173>.

Use that exact address each time. Your browser stores your goals under it, so a different browser or address starts empty.

### Everyday commands

Run these in the same folder.

| To do this | Run |
| --- | --- |
| Stop the app | `docker compose stop` |
| Start it again | `docker compose up -d` |
| Update after the files change | `docker compose up -d --build` |
| See whether it's running | `docker compose ps` |
| See its messages | `docker compose logs` |
| Remove it | `docker compose down --rmi all` |

Unless you stop it, the app comes back whenever Docker starts. On Windows and macOS, Docker Desktop has a setting to open when you sign in.

### Where your goals are kept

Your goals are in your browser, not in Docker. Stopping, updating or removing the container doesn't delete them, but clearing your browser's site data does. Connect Google Sheets, or download a backup from **Settings** now and then.

## 3. Connect Google Sheets (optional)

Google only lets registered apps show a sign-in button, so you register your copy once in your own Google account. It's free, and you can ignore anything about billing or a free trial. The app's first page shows these same steps, with buttons to copy what you need.

1. **Create a project.** Open [New project](https://console.cloud.google.com/projectcreate), type any name and choose **Create**. Check that its name shows at the top of the Google page, and keep it selected for every step below.
2. **Turn on Sheets and Drive.** Open the [Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com) and choose **Enable**. Do the same for the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com).
3. **Name the app.** Open [Google Auth Platform](https://console.cloud.google.com/auth/overview) and choose **Get started**. Enter `Unrecognizable` as the app name and your own email for both contacts, and choose **External** as the audience. Agree to Google's policy, then choose **Create**.
4. **Give yourself access.** Open [Audience](https://console.cloud.google.com/auth/audience). Under **Test users**, choose **Add users**, enter the Google address you'll sign in with, and save.
5. **Create the client ID.** Open [Clients](https://console.cloud.google.com/auth/clients) and choose **Create client**. The application type is **Web application**. Under **Authorized JavaScript origins**, choose **Add URI** and enter `http://localhost:5173`. Leave the redirect URIs empty and choose **Create**.
6. **Paste it into the app.** Copy the client ID, which ends in `.apps.googleusercontent.com`, and save it on the app's first page. Then choose **Sign in with Google**.

When you sign in, Google may say it hasn't verified the app. That's normal, because you registered it yourself. Choose **Continue** and allow access to Drive files.

You don't need the client secret. The first sync creates a spreadsheet called "Unrecognizable goals". On another computer, use the same client ID and Google account, and the app finds that spreadsheet.

- **Permission:** the app asks only for `drive.file`, which covers files it creates. It can't see the rest of your Drive.
- **Signing in again:** Google's sign-in lasts about an hour and isn't saved, so pressing Sync may briefly open a Google window.
- **Editing the sheet:** make changes in the app. `Goals`, `Milestones` and `Tasks` are summaries that each sync rewrites. `Completions` and `Changes` hold the real history.
- **Long gaps:** Google deletes sign-in clients that go unused for six months, after an email warning. Your data isn't affected; create a new client if it happens.

To build the client ID into the app instead of pasting it, copy `.env.example` to `.env`, fill it in, and run `docker compose up -d --build`.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `docker` isn't recognized, or command not found | Close the terminal and open a new one. If that doesn't help, install Docker again. |
| Cannot connect to the Docker daemon, or a "docker_engine" pipe error | Open Docker Desktop and wait until it's running. On Linux, run `sudo systemctl start docker`. |
| Permission denied while connecting to Docker (Linux) | Do step 3 of the Linux instructions, then log out and back in. |
| Port is already allocated, or address already in use | Something else is using 5173. Copy `.env.example` to `.env`, remove the `#` before `APP_PORT`, choose another number such as 5180, and start again. Open that address instead, and add it to your Google client. |
| Docker Desktop says virtualization isn't enabled (Windows) | Turn on virtualization in your PC's BIOS or UEFI settings. [Docker's help page](https://docs.docker.com/desktop/troubleshoot-and-support/troubleshoot/topics/) explains how. |
| The app looks unchanged after an update | Leave the page open for a few seconds, then reload it. The browser keeps a copy so the app can open offline. |
| Google says "Access blocked" | Add the address you're signing in with under [Test users](https://console.cloud.google.com/auth/audience). |
| Google says "origin_mismatch" | The address in step 5 of the Google setup must be exactly `http://localhost:5173`, with no slash at the end. |
| Your goals are missing | Check that you're using the same browser and `http://localhost:5173`. If you connected Google, sign in and sync. |

## For developers

```
src/core    Scheduling, progress, streaks and history. No browser or network code.
src/data    Browser storage. Every write goes through repo.ts, which logs it.
src/sync    Google sign-in, the Drive and Sheets calls, and two-way sync.
src/ui      Shared interface pieces.
src/pages   One file per screen.
src/app-name.ts   The app's name, and which older names must stay.
docker      Web server settings for the container.
```

- **History comes first.** Each save adds a row describing what changed. For each field the latest change wins, so devices can sync in any order and end up the same. Completions are a separate list, and undoing one adds a row instead of erasing it.
- **Missed and overdue are calculated**, never stored. A "3 times a week" task is missed only when the week has too few days left.
- **Schedule changes apply from today.** Earlier days keep the schedule they had.
- **Progress:** one-time and "any time" tasks count what's done. Recurring tasks count what's done out of everything due by the deadline; without a deadline, they use a 28-day window. Milestones average their tasks, and goals average their milestones. Skipped days don't count against you.
- **The container** serves static files with nginx, as a non-root user on a read-only file system, and only to this computer.

With [Node.js](https://nodejs.org) 22 or newer:

```bash
npm install
npm run dev
npm test
npm run build
```

On Linux without Node, put `scripts/node.sh` before each command to run it in Docker. The development server uses <http://localhost:5174>, so it can run next to the container. Add that address to your Google client if you want to sign in there. Tests use an in-memory copy of the Google APIs, so they need no account.

## Privacy

Data goes only to your browser and your Google Drive. The Google token stays in memory and is never saved.
