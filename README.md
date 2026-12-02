# Cadence

Cadence is a Pomodoro timer with a task list and a record of your focus sessions. Pick a task, start a focus block, and check Analytics to see your focus time for the day.

[Use Cadence](https://cadence.mdargahwala.tech)

## The timer

The default cycle is 25 minutes of focus, then a 5-minute break. After four focus rounds, the break lasts 15 minutes. You can change all three durations in Settings, along with the theme, volume, alarm sound, and whether the next interval starts automatically.

Pin a task to show it on the timer. Tasks can be added, completed, or deleted. New accounts come with four sample tasks; they're just examples and can be removed.

**Reset** restarts the current interval. **Reset all** returns to round one. **Skip** moves to the next interval. All three preserve the focus time already spent; switching modes preserves it too.

Analytics include elapsed focus time from partial and active intervals, even when they have not finished. Live time refreshes at each full minute, including while viewing Analytics; paused time and breaks add no focus time. An interval left running in a closed browser counts only up to its deadline. Finalized intervals retain their exact elapsed seconds. Daily totals, averages and weekly charts use hours, minutes and seconds (for example, `1h 30m`) instead of decimal hours.

## Keyboard and tab

On the timer: **Space** starts or pauses, **R** resets the interval, **S** skips, **1 / 2 / 3** choose focus, short break or long break, **T** cycles themes (Shift+T goes back), **?** lists shortcuts, and **Esc** closes dialogs or stops the alarm. While an interval is running or paused, the browser tab shows the countdown and a progress-ring icon.

## Themes and minimalist settings

Twelve named worlds. Each has its own motion, its own interface style (type, shapes, buttons and a glyph), and a story that follows your focus block. When a block ends, each world marks it in its own way, and starting or pausing sends a ripple through it.

| World | How it moves | Over a focus block | When it ends |
|---|---|---|---|
| **Nebula Bloom** | Gas that breathes; new stars flare and settle | A star ignites for every fortieth of the block | Supernova |
| **Event Horizon** | Starlight bends around the hole; the near side of the disk is brighter | The disk tightens and heats up | Photon-ring flare and shockwave |
| **Painted Valley** | Cloud shadows cross the painting; birds pass in formation | Morning light ripens to golden hour | Sunbeams |
| **Abyssal Ballet** | Jellyfish swim in pulses: contract, surge, coast | You sink deeper; the water darkens and glows | The swarm lights up in a wave |
| **Lantern Drift** | Lanterns sway, flicker and reflect at three depths | Lanterns are released from the lake | A burst of lanterns |
| **Cherry Blossom** | Calm spells and gusts; petals tumble in 3D | Petals gather on the ground | A whirlwind |
| **Rivers of Color** | Laminar marbling you can drag with the cursor | The colour saturates | A marbling comb |
| **Stardust** | True orbits that precess; occasional shooting stars | Orbits gather into a ring | A meteor shower |
| **Firefly Grove** | Fireflies wander and blink | Their blinks fall into step (Kuramoto coupling) | Every firefly flashes at once |

The cursor also stirs most worlds: petals scatter, fireflies come closer, jellyfish veer away, starlight bends. Switching theme opens the new world as a circle from where you clicked.

Three more worlds have their own scenes, dials and signature events, but no focus-block story yet:

- **Aurora Veil** — folded green/violet curtains over a frozen lake, a luminous ribbon dial, and occasional auroral crowns.
- **Rainlit Window** — refracting drops over original blurred city artwork, a clear glass countdown, merging raindrops, and passing headlights.
- **Dune Reverie** — warm sculpted dunes, fine drifting sand, a sand medallion, distant dust devils, and ridge gusts.

The other worlds have their own moments: star births and dust waves in Nebula Bloom; bird flocks and sunbreaks in Painted Valley; glowing fish and bioluminescent pulses in Abyssal Ballet; lantern releases and lake breezes in Lantern Drift; blossom gusts in Cherry Blossom; pigment blooms and folds in Rivers of Color; meteors and constellations in Stardust; and firefly waves and falling leaves in Firefly Grove. Events vary their timing and paths. Comets arrive 20–40 art seconds apart and supernovae 90–150 art seconds apart; Gentle and Expressive pace scale those times. Events and their dial reactions use the same accumulated clock as ambient movement, so pause/reduced motion freezes them and hidden tabs do not skip ahead. Dial overlays leave a clear central area for the digits.

The gallery has a **Preview event** button for every world. Successive clicks cycle through that world's moments without seeking or restarting its ambient artwork; previewing explicitly resumes gallery motion. The gallery starts paused when the system requests reduced motion. Normal timer scenes need no interaction to receive events.

The old Graphite, Ember, Mist and Clay selections are retired. Saved Graphite maps to Nebula Bloom, Ember to Lantern Drift, and Mist/Clay to Painted Valley. Existing animated selections stay intact.

The scenes use local canvas artwork, evolving GPU gas/pigment fields and canvas fallbacks. A shared, accumulated art clock keeps backgrounds and timers continuous through settings/sync updates, pace changes and pause/resume. Smooth nonperiodic fields and independently regenerated travelers give each new lantern, jellyfish, ripple and particle a fresh route; entrances and exits fade without a scene restart. Particle trails use elapsed-time fading, and the shared GPU drawing buffer stays allocated between background, timer and thumbnail renders. Main scenes and timer artwork follow display frames. Painted Valley layers moving mist, light and water over a bundled oil painting created with the built-in image generation tool; its prompt is in `public/art/README.md`. Minimalist settings control backgrounds, motion, timer artwork, cursor effects, details, sounds and **Immersive focus**, which fades the controls during a running focus block until you move the pointer or press a key. With motion off, scenes stay still and no flourishes play. Theme previews in Settings render a still frame and animate only while pointed at. Flow mode runs while the timer is idle. Choose Gentle, Fluid or Expressive pace, pause it explicitly, or enable Follow system reduced motion. Settings links to a music-free gallery at `/living-themes.html`, with a scene-only view, a time-remaining scrubber that drives each world's story, and buttons to preview the start ripple and completion flourish. Only visible gallery scenes animate.

Visual references include [NASA's black hole accretion disk visualization](https://svs.gsfc.nasa.gov/13326/), [Webb's Cosmic Cliffs](https://esawebb.org/images/weic2205a/), and [Cézanne's mountain/valley oil painting at the Met](https://www.metmuseum.org/art/collection/search/435877). These inform the original generated compositions; no reference images or videos are embedded. The black hole is an artistic interpretation. Earlier scenes take inspiration from [Refik Anadol](https://refikanadol.com/works/unsupervised/) and [teamLab](https://www.teamlab.art/).

New procedural scenes take visual inspiration from [NASA's aurora curtains and colors](https://science.nasa.gov/sun/auroras/), [Lucas Bebber's rain and water experiments for Codrops](https://tympanus.net/codrops/2015/11/04/rain-water-effect-experiments/), and [NASA's wind-sculpted dune ripples](https://science.nasa.gov/resource/two-sizes-of-ripples-on-surface-of-martian-sand-dune/). Their artwork and event renderers are original local canvas code; reference assets and code are not bundled.

## Alarm sounds

Choose Glass chimes, Warm piano, Singing bowl, Harp cascade, Water droplets, Soft pulse or Silent. They use layered instruments with soft attacks and bounded echo tails, rather than a loud square-wave siren. Selecting a sound is silent; Preview plays one phrase, limited to three seconds.

When music was playing, Settings controls a **chime count**, defaulting to **3**. One chime is a complete play of the selected instrument phrase, including its natural decay and echoes. The next chime starts when that sound finishes, so each instrument has its own timing. The whole sequence is scheduled on the audio clock and finishes after the requested number of complete chimes, with a chimes-remaining indicator. Old music-duration settings fall back to 3 chimes rather than being interpreted as counts. Without music, the normal duration (0 means until dismissed) and repeat interval still apply. Cadence captures music playback before the focus-to-break pause, and the notice remains after the sound finishes. See the [Web Audio scheduling reference](https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode/start).

## Spotify

### Windows desktop: works with Spotify Free

Settings → Spotify defaults to **Windows desktop**. Download the helper ZIP from Settings, unzip it and run Start-Cadence-Desktop.cmd. Its local page has a Show pairing code button for the temporary code. Paste that code in Cadence and connect. Choose a song in Spotify first. No developer app, Premium subscription, Spotify login, third-party package or admin rights are needed for this route.

The helper page and compact player have a **Like / unlike song** button using [Spotify's documented Alt+Shift+B shortcut](https://support.spotify.com/us/article/keyboard-shortcuts/). It brings Spotify to the front and toggles the song's saved state. It is not an add-only action: an already liked song can be unliked. The helper checks that the song has not changed and that Spotify has focus before sending the shortcut; rapid double clicks are ignored. It never sends playback keys for this action. The helper page can use this button before timer pairing. Update and restart the helper to get these controls.

Title, artist and artwork refresh every two seconds. Metadata polling starts when the timer becomes signed in, even if desktop pairing finished earlier, and routine settings/sync updates do not restart its interval. Helper playback and metadata checks remain separate from the Like/Unlike action.

Some Spotify versions supply song details through Windows but omit the thumbnail. Cadence preserves the album name and, when **Look up missing covers** is enabled, searches [MusicBrainz](https://musicbrainz.org/) and [Cover Art Archive](https://coverartarchive.org/) using only album and artist names. The setting can be disabled under Spotify. It requires no helper update or Spotify credentials. The browser performs the lookup directly, avoiding catalog failures on datacenter requests; the same-origin endpoint remains a fallback. Once a matching album is found, its cover loads directly from Cover Art Archive, without depending on a second cover-metadata request. The lookup runs separately from playback and song updates. Results are cached; catalog outages retry later. Matching checks artist identity and album names/aliases, including conservative unique Arabic/Latin matches within a verified artist. The Fadel Chaker alias is verified against [his MusicBrainz record](https://musicbrainz.org/artist/b3f5bc93-c962-458f-961e-d861e6e0c828/aliases). Catalog artwork links to its source record. An unavailable, invalid or loading image keeps the music-note placeholder visible; failed image loads retry after a minute rather than leaving a broken cover.

The helper uses [Windows media sessions](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssession) to target Spotify, including play, pause, previous/next, seeking, metadata and available album artwork. It never sends a system-wide media-key toggle. Controls that Spotify disables, including restrictions during ads or on Free accounts, remain unavailable.

It binds only to 127.0.0.1:17842, checks the request host and origin, and requires a random per-run pairing code and a paired-tab ID. The code stays in tab session storage and is never synced to Cloudflare. The browser may ask for local-network permission. The helper owns the absolute focus deadline and a heartbeat lease, allowing background-browser throttling. It pauses on a close signal or within 90 seconds of lost contact, or at the focus deadline, whichever comes first. It pauses once at a timer boundary, then releases control; manually restarted desktop playback is respected while idle. Pairing itself does not take over playback. It runs hidden and does not install a Windows startup task. Stop it from its local page.

### Optional Web API: Premium required

The Web API route remains available in Settings for other devices. It uses a Spotify Developer app’s public Client ID and PKCE authorization; no client secret is needed. This route requires [Spotify Premium and the app’s applicable allowlist](https://developer.spotify.com/documentation/web-api/concepts/quota-modes).

Both routes offer Off, Hide (controls only), Minimalist, Full, or album-cover-only layouts and an optional song name. Music resumes only during a running focus interval. Pause/reset, breaks, alarms, Off, disconnect and sign-out pause it. A manual music pause lasts until the next focus block. Cadence and the chosen connection must remain available for automation.

## Accounts and saving

Every page needs you to sign in. Only the sign-in pages, the icon and `/api/health` are public. Create an account at `/register` with a name and a password of at least 8 characters. Signing in with the same name and password on another device brings back your tasks, settings and saved sessions.

Sign-in works the same way as on the APUSH site ([`src/auth.js`](src/auth.js) has the details):

- **Password check.** Salted PBKDF2-SHA256 (100,000 rounds) with a constant-time comparison. An unknown name takes as long to reject as a wrong password.
- **Session cookie.** A 256-bit `__Host-` cookie that is `Secure`, `HttpOnly` and `SameSite=Strict`. D1 stores only the SHA-256 of each token.
- **Session length.** Sessions last 12 hours and end on sign-out. If a session ends while Cadence is open, new work stays on that device and a banner links back to sign-in.
- **Lockout.** 5 failed attempts per IP address in 15 minutes, or 30 for one account in an hour, pause sign-in. Each IP address can create 10 accounts an hour.
- **Request checks.** Sign-in, sign-out, registration and API writes must come from this site, checked with the Origin and Sec-Fetch-Site headers. An account can only reach its own workspace.
- **Accounts with a PIN.** Accounts made before passwords existed sign in once with their PIN as the password. They then have to choose a password, which replaces the PIN and signs out their other devices.

The countdown, mode, running/paused state and round progress sync between instances signed into the same account. Each instance counts down from one shared deadline, with its clock adjusted against server time. Visible instances check for changes every second; hidden instances check every five seconds, subject to browser throttling. Opening or returning to a tab checks immediately. Reloads restore the shared interval. A browser's earlier local timer migrates only when no shared timer exists yet.

Timer transitions and their history entries are saved together. Concurrent completions record the interval once. Pending changes survive an offline reload; if another device has advanced the timer meanwhile, its accepted progress wins when the older device reconnects.

The page saves account data in localStorage before sending changes to a Cloudflare Worker and D1 database. It retries failed writes, shares updates between tabs, and checks for changes from other devices every minute. Duplicate session uploads are ignored by ID; competing task and settings edits are resolved by timestamps.

You can keep using an already loaded page during a connection failure. Signing in and syncing still need the network. There is no service worker, so loading the page from scratch offline is not guaranteed. Unsynced changes can be lost if you clear browser storage.

## Local setup

Install Node.js and npm compatible with [Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/), then run:

```sh
npm ci
npm run db:migrate:local
npm run dev
```

Open the URL printed by Wrangler, normally `http://localhost:8787`, and create an account. This uses a local D1 database with its own accounts.

`npm test` runs analytics, art scene rendering, timer/appearance regressions, mocked Spotify playback checks, and local Worker API tests. Spotify checks use a fake clock and mocked transport, not a live Spotify account. The API tests use a fresh local database for each run. The Python browser checks in `test/browser.test.py` need Python Playwright (set `CADENCE_CHROME` to use a specific Chrome) and are not part of that command.

## Hosting a copy

The repository's `wrangler.toml` contains the existing site's domain and database ID. Replace those with your own before deploying.

Sign in with `npx wrangler login`, then create a database with `npx wrangler d1 create cadence`. Set its ID in the `DB` binding, keeping the database name `cadence` and the `migrations/` directory. Replace the custom domain in `[[routes]]`, or remove that block to use a Workers subdomain.

```sh
npm run db:migrate:remote
npm run deploy
```

Apply the migrations before deploying this version: `0004_password_sessions.sql` adds the password, session and lockout tables.

The frontend is in `public/Pomodoro.dc.html`. `public/sync.js` handles saving, `public/analytics-core.js` calculates the statistics, and `src/` contains the API, D1 queries, sign-in code (`auth.js`) and sign-in pages (`pages.js`). React 18 is served locally; fonts come from Google Fonts.

## Current limitations

There is no password reset or account recovery yet, and no way to change a password once it is set. Because the cookie is `SameSite=Strict`, opening Cadence from a link on another site shows the sign-in page even while you are signed in.

The state API returns up to 5,000 sessions without pagination. Server analytics query focus history separately, so browser totals can differ when older sessions are missing from its cache.

## License

[MIT](LICENSE)

