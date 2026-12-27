# Unrecognizable (local files version)

Break goals into milestones and tasks, and see what to do today. It runs on your own computer with Docker, on Windows, macOS or Linux, and saves everything to a JSON file in its folder. There's no account, nothing is sent anywhere, and it's free. It starts empty.

This is the `local-json` branch. To keep your goals in the browser and a Google Sheet instead, see [Two versions](#two-versions).

**New here?** Follow the two steps below, then read the [user guide (PDF)](docs/Unrecognizable-User-Guide.pdf) to see how each screen works.

1. [Install Docker](#1-install-docker)
2. [Start the app](#2-start-the-app)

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

1. Get the project folder. On its [GitHub page for this version](https://github.com/vamsig24/unrecognizable/tree/local-json), check that the branch menu says **local-json**, then choose **Code › Download ZIP** and unzip it somewhere you'll keep it, because your goals are saved inside. If you use Git, you can run this instead:

   ```bash
   git clone -b local-json https://github.com/vamsig24/unrecognizable.git unrecognizable-local
   ```

2. Open a terminal in the folder that contains `docker-compose.yml`:
   - **Windows:** open the folder in File Explorer, right-click an empty area and choose **Open in Terminal**. On Windows 10, type `powershell` in the address bar and press Enter.
   - **macOS and Linux:** type `cd`, a space, then drag the folder onto the terminal window and press Enter.
3. Start it. The first time needs an internet connection and can take a few minutes.

   ```bash
   docker compose up -d
   ```

4. Open <http://localhost:5175>.

### Everyday commands

Run these in the same folder.

| To do this | Run |
| --- | --- |
| Stop the app | `docker compose stop` |
| Start it again | `docker compose up -d` |
| Update after the files change | `docker compose up -d --build` |
| See whether it's running | `docker compose ps` |
| See its messages | `docker compose logs` |
| Remove it, but keep your goals | `docker compose down --rmi all` |

Unless you stop it, the app comes back whenever Docker starts. On Windows and macOS, Docker Desktop has a setting to open when you sign in.

## Your files

```
data/unrecognizable.json    Everything: goals, milestones, tasks, completions and history
data/backups/               A copy from each day you use the app, before each import and before clearing
```

Every change saves by itself. Any browser on this computer shows the same goals, because they all use this file.

- **Keep it safe:** copy the `data` folder anywhere you like. The app keeps the newest 60 backups.
- **Move to another computer:** stop the app, copy the `data` folder into the new copy of the app, and start it there. Or use **Settings › Download a copy** and import that file on the other computer.
- **Go back to a backup:** copy a file from `data/backups` over `data/unrecognizable.json`, then return to the app.
- **Use another folder:** copy `.env.example` to `.env` and set `DATA_FOLDER`. A folder that syncs, such as OneDrive or Dropbox, works if you use the app on one computer at a time.
- **Privacy:** the file isn't encrypted, so anyone who can open your files can read it. Git ignores everything in `data`, so your goals can't be committed by accident.

### Import JSON files

Choose **Settings › Import JSON** and pick one or more files. The app shows what will be added and updated, and changes nothing until you confirm. Something missing from the file is never deleted. You can import:

- a copy of `unrecognizable.json`, from this computer or another one. Where both sides changed the same detail, the newest change wins.
- a backup from the Google Sheets version (**Settings › Download backup** there).
- a file you write yourself, like this one:

```json
{
  "goals": [
    { "id": "run", "title": "Run a 10 km race", "category": "Health", "priority": "high", "deadline": "2027-03-01" }
  ],
  "milestones": [
    { "id": "run-6k", "goalId": "run", "title": "Run 6 km", "deadline": "2027-01-15" }
  ],
  "tasks": [
    { "id": "easy-run", "milestoneId": "run-6k", "title": "Easy run", "schedule": { "type": "weekly", "times": 3 } },
    { "id": "stretch", "goalId": "run", "title": "Stretch", "schedule": { "type": "daily" } }
  ],
  "completions": [
    { "taskId": "easy-run", "date": "2026-12-26" }
  ]
}
```

Only a title is required for a goal, plus what it belongs to for milestones and tasks, and a schedule for tasks. To update something, use the same `id`. Without an `id`, the app matches by title or adds a new item. Dates are `YYYY-MM-DD`, and a priority is `high`, `medium` or `low`.

| Schedule | Means |
| --- | --- |
| `{ "type": "daily" }` | Every day |
| `{ "type": "weekly", "times": 3 }` | Three times a week, on any days |
| `{ "type": "weekdays", "days": [1, 3, 5] }` | Monday, Wednesday and Friday (Sunday is 0). Add `"every": 2` for every other week. |
| `{ "type": "interval", "every": 3 }` | Every 3 days |
| `{ "type": "monthly", "day": 31 }` | Once a month, or on the last day of shorter months |
| `{ "type": "once", "date": "2027-01-20" }` | One time |
| `{ "type": "flexible", "count": 12 }` | 12 times in total, at any time |

### Edit the file directly

You can also open `data/unrecognizable.json` in a text editor. Change the `goals`, `milestones`, `tasks`, `settings` or `completions` lists, save, and return to the app. It adds your edits to each item's history. Here, unlike with an import, taking an item out of a list deletes it from the app.

Leave each `id` and the `changes` list as they are. If the file has a mistake, the app tells you where it is and doesn't save over it until it's fixed.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `docker` isn't recognized, or command not found | Close the terminal and open a new one. If that doesn't help, install Docker again. |
| Cannot connect to the Docker daemon, or a "docker_engine" pipe error | Open Docker Desktop and wait until it's running. On Linux, run `sudo systemctl start docker`. |
| Permission denied while connecting to Docker (Linux) | Do step 3 of the Linux instructions, then log out and back in. |
| Port is already allocated, or address already in use | Something else is using 5175. Copy `.env.example` to `.env`, remove the `#` before `APP_PORT`, choose another number such as 5180, and start again. Your goals are still there at the new address. |
| Docker Desktop says virtualization isn't enabled (Windows) | Turn on virtualization in your PC's BIOS or UEFI settings. [Docker's help page](https://docs.docker.com/desktop/troubleshoot-and-support/troubleshoot/topics/) explains how. |
| "Not saved yet" in the app | The app was stopped. Start it again with `docker compose up -d`. Your changes wait in the browser and save once it's back. |
| "There's a mistake in your data file" | Correct the line it names, or copy the newest file from `data/backups` over `data/unrecognizable.json`. |
| The app isn't allowed to write to its data folder | Check that you own the `data` folder and can create files in it, then run `docker compose restart`. |
| Your goals are missing | Check that you started the app from the same folder as before. Each copy of the project has its own `data` folder. |

## For developers

```
server        The small web server. Reads and writes the data file, and keeps backups.
src/core      Scheduling, progress, streaks and history. No browser or file code.
src/data      The browser's working copy. Every write goes through repo.ts, which logs it.
src/storage   The file format, import, and keeping the browser and the file the same.
src/ui        Shared interface pieces.
src/pages     One file per screen.
```

- **History comes first.** Each save adds a row describing what changed. For each field the latest change wins, so files can be merged in any order and end up the same. Completions are a separate list, and undoing one adds a row instead of erasing it.
- **Saving:** the browser sends the whole file along with a tag of the version it last read. If the file has changed since, the server refuses, and the browser reads the new version, merges and tries again. The server writes a new file and swaps it in, so a crash can't leave half a file.
- **Missed and overdue are calculated**, never stored. A "3 times a week" task is missed only when the week has too few days left.
- **Schedule changes apply from today.** Earlier days keep the schedule they had.
- **Progress:** one-time and "any time" tasks count what's done. Recurring tasks count what's done out of everything due by the deadline; without a deadline, they use a 28-day window. Milestones average their tasks, and goals average their milestones. Skipped days don't count against you.
- **The server** uses only Node's own modules. It answers only to addresses on this computer and turns away requests from other websites. In Docker it runs on a read-only file system, as the owner of the data folder.

With [Node.js](https://nodejs.org) 22.18 or newer you don't need Docker:

```bash
npm install
npm start
```

That builds the app and opens it to this computer at <http://localhost:5175>. For development, `npm run dev` uses <http://localhost:5176> and its own `data-dev` folder, and `npm test` runs the tests. On Linux without Node, put `scripts/node.sh` before each command to run it in Docker.
