const cadenceUrl = 'https://cadence.mdargahwala.tech/?spicetify=1';
const cadenceOrigin = new URL(cadenceUrl).origin;
const playbackChannel = 'cadence-spicetify-v1';
let cadenceFrame;
let focusDeadline = 0;
let stopTimer;

function stopFocusPlayback() {
  if (!focusDeadline) return;
  clearTimeout(stopTimer);
  focusDeadline = 0;
  return Spicetify.Player.pause();
}

function setFocusDeadline(deadline) {
  const remaining = deadline - Date.now();
  if (!Number.isFinite(deadline) || remaining <= 0 || remaining > 86400000) return false;
  clearTimeout(stopTimer);
  focusDeadline = deadline;
  stopTimer = setTimeout(() => {
    Promise.resolve().then(stopFocusPlayback).catch(error => console.error('Cadence could not pause Spotify.', error));
  }, remaining);
  return true;
}

function playerState(player) {
  const item = player.data?.item;
  if (!item) return null;
  const metadata = item.metadata || {};
  const cover = metadata.image_xlarge_url || metadata.image_url || '';
  const artwork = /^spotify:image:[a-f0-9]+$/i.test(cover)
    ? 'https://i.scdn.co/image/' + cover.split(':')[2]
    : (/^https:\/\//i.test(cover) ? cover : '');
  const uri = /^spotify:(track|episode):([a-z0-9]+)$/i.exec(item.uri);
  return {
    is_playing: player.isPlaying(),
    progress_ms: player.getProgress(),
    item: {
      id: item.uri,
      name: metadata.title || item.name || 'Spotify',
      duration_ms: player.getDuration(),
      artists: [{ name: metadata.artist_name || '' }],
      album: { name: metadata.album_title || '', images: artwork ? [{ url: artwork }] : [] },
      external_urls: { spotify: uri ? 'https://open.spotify.com/' + uri[1] + '/' + uri[2] : 'https://open.spotify.com' },
    },
  };
}

async function handlePlaybackMessage(event) {
  const { data, origin, source } = event;
  if (origin !== cadenceOrigin || source !== cadenceFrame?.contentWindow || data?.channel !== playbackChannel) return;

  const { id, action, value } = data;
  if (!Number.isSafeInteger(id) || id < 1) return;
  const reply = payload => source.postMessage({ channel: playbackChannel, id, ...payload }, cadenceOrigin);
  const player = Spicetify.Player;
  try {
    switch (action) {
      case 'status': break;
      case 'play':
        if (!setFocusDeadline(value)) throw Error('Start a focus interval to play music.');
        await player.play();
        // A pause or expiry may have arrived while Spotify was resuming.
        if (!focusDeadline) await player.pause();
        break;
      case 'pause':
        await player.pause();
        break;
      case 'release':
        await stopFocusPlayback();
        break;
      case 'deadline':
        if (focusDeadline && !setFocusDeadline(value)) await stopFocusPlayback();
        break;
      case 'next': await player.next(); break;
      case 'previous': await player.back(); break;
      case 'back': await player.skipBack(15000); break;
      case 'forward': await player.skipForward(15000); break;
      case 'like':
        if (typeof value !== 'string' || !/^spotify:track:[a-z0-9]+$/i.test(value) || value !== player.data?.item?.uri) {
          throw Error('Select a Spotify track before changing its saved status.');
        }
        await player.toggleHeart();
        break;
      default: return;
    }
    reply({ state: playerState(player) });
  } catch (error) {
    reply({ error: typeof error?.message === 'string' ? error.message : 'Spotify could not complete that action.' });
  }
}

window.addEventListener('message', handlePlaybackMessage);

function CadencePage() {
  const { createElement, useLayoutEffect, useRef } = Spicetify.React;
  const page = useRef(null);

  useLayoutEffect(() => {
    const host = page.current.closest('.Root__main-view') || page.current;

    // Keep the document mounted when Spotify changes routes so its timer,
    // alarms, and playback connection can continue running in the background.
    if (cadenceFrame?.parentElement !== host) {
      cadenceFrame?.remove();
      cadenceFrame = document.createElement('iframe');
      cadenceFrame.title = 'Cadence timer';
      cadenceFrame.src = cadenceUrl;
      // Chromium uses this policy to decide whether Cadence can identify the Spotify origin.
      cadenceFrame.referrerPolicy = 'strict-origin';
      cadenceFrame.allow = 'autoplay';
      Object.assign(cadenceFrame.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        border: '0',
        background: '#0e1013',
        zIndex: '2',
      });
      host.appendChild(cadenceFrame);
    }

    const frame = cadenceFrame;
    frame.hidden = false;
    return () => { frame.hidden = true; };
  }, []);

  return createElement('div', { ref: page, style: { position: 'relative', height: '100%' } });
}

function render() {
  return Spicetify.React.createElement(CadencePage);
}
