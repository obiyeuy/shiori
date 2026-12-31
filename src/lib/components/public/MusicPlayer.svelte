<script lang="ts">
  import { afterPageLoad } from '$lib/client/page-idle';
  import { onMount, tick } from 'svelte';
  import { onElementError } from '$lib/actions/media-events';
  import { trapFocus } from '$lib/actions/trap-focus';
  import { afterNavigate } from '$app/navigation';
  import { RANDOM_PLAYLIST_ID, randomPlaylist, type PlaylistSummary } from '$lib/music/types';
  import Select from '$lib/components/ui/Select.svelte';
  import {
    filterTracks,
    formatTime,
    parsePlaylistResponse,
    parsePlaylistsResponse,
    playlistFailureMessage,
    readMusicState,
    readMusicPreferences,
    MUSIC_STORAGE_KEY,
    MUSIC_PREFERENCES_KEY,
    type Track
  } from '$lib/client/music';
  import NavIcon from './NavIcon.svelte';
  let tracks = $state<Track[]>([]),
    current = $state<Track>(),
    audio = $state<HTMLAudioElement>(),
    dialog = $state<HTMLDialogElement>(),
    sourceId = $state<string | null>(null);
  let loading = $state(true),
    error = $state(''),
    playing = $state(false),
    buffering = $state(false),
    expanded = $state(false),
    minimized = $state(false);
  let progress = $state(0),
    duration = $state(0),
    volume = $state(1),
    view = $state<'now' | 'list'>('now'),
    query = $state(''),
    failedCover = $state('');
  let pendingSeek = 0,
    lastSaved = 0,
    ready = false,
    opener: HTMLElement | null = null,
    playbackGeneration = 0,
    activePlaybackGeneration = -1;
  let playlistError = $state('');
  let playlists = $state<PlaylistSummary[]>([randomPlaylist]);
  let playlistId = $state(RANDOM_PLAYLIST_ID);
  let playlistChoice = $state(RANDOM_PLAYLIST_ID);
  let catalogError = $state('');
  let requestGeneration = 0;
  let catalogGeneration = 0;
  let queueRequest: AbortController | undefined;
  let catalogRequest: AbortController | undefined;
  let startMusic: (() => void) | undefined;
  let artworkReady = $state(false);
  let failedPlaylistId: string | undefined;
  const displayError = $derived(error || playlistError);
  const index = $derived(tracks.findIndex((track) => track.id === current?.id));
  const filtered = $derived(filterTracks(tracks, query));
  const total = $derived(duration || current?.duration || 0);
  function persist() {
    if (!ready) return;
    try {
      localStorage.setItem(MUSIC_PREFERENCES_KEY, JSON.stringify({ playlistId, volume }));
      if (!current) return;
      const currentTime =
        pendingSeek > 0
          ? pendingSeek
          : audio && sourceId === current.id && audio.readyState >= 1
            ? audio.currentTime
            : progress;
      localStorage.setItem(MUSIC_STORAGE_KEY, JSON.stringify({ track: current, progress: currentTime, volume }));
    } catch {
      /* Storage may be unavailable. */
    }
  }
  async function load(id = playlistId) {
    const generation = ++requestGeneration;
    queueRequest?.abort();
    queueRequest = new AbortController();
    playlistChoice = id;
    loading = true;
    playlistError = '';
    try {
      const response = await fetch(
        id === RANDOM_PLAYLIST_ID ? '/api/music/playlist' : `/api/music/playlist?id=${encodeURIComponent(id)}`,
        { signal: queueRequest.signal }
      );
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(playlistFailureMessage(body));
      const incoming = parsePlaylistResponse(body);
      if (generation !== requestGeneration) return false;
      tracks = incoming;
      // Selecting a queue keeps the current audio element and playback position intact.
      current ??= incoming[0];
      playlistId = id;
      playlistChoice = id;
      failedPlaylistId = undefined;
      query = '';
      persist();
      return true;
    } catch (e) {
      if (generation !== requestGeneration) return false;
      playlistChoice = playlistId;
      failedPlaylistId = id;
      playlistError = e instanceof Error ? playlistFailureMessage({ error: e.message }) : '音乐服务暂不可用';
      return false;
    } finally {
      if (generation === requestGeneration) loading = false;
    }
  }
  async function playCurrent() {
    if (!audio || !current) return;
    error = '';
    const generation = playbackGeneration;
    try {
      if (sourceId !== current.id) {
        sourceId = current.id;
        activePlaybackGeneration = -1;
        await tick();
        audio.load();
      }
      if (generation !== playbackGeneration || !audio || !current || sourceId !== current.id) return;
      await audio.play();
      if (generation === playbackGeneration) activePlaybackGeneration = generation;
    } catch {
      if (generation === playbackGeneration) {
        playing = false;
        buffering = false;
        error = '播放失败，请重试或换一首';
      }
    }
  }
  function toggle() {
    if (!audio || !current) return;
    if (audio.paused) void playCurrent();
    else audio.pause();
  }
  async function choose(nextIndex: number) {
    if (nextIndex < 0 || nextIndex >= tracks.length) return;
    if (nextIndex === index) {
      await playCurrent();
      return;
    }
    playbackGeneration++;
    pendingSeek = 0;
    progress = 0;
    duration = 0;
    error = '';
    buffering = false;
    current = tracks[nextIndex];
    sourceId = null;
    if (audio) audio.currentTime = 0;
    await tick();
    persist();
    await playCurrent();
  }
  function next() {
    if (tracks.length) void choose((index + 1) % tracks.length);
  }
  function previous() {
    if (tracks.length) void choose(index < 0 ? tracks.length - 1 : (index - 1 + tracks.length) % tracks.length);
  }
  function metadata() {
    duration = Number.isFinite(audio?.duration) ? audio!.duration : (current?.duration ?? 0);
    if (audio && pendingSeek > 0) {
      audio.currentTime = Math.min(pendingSeek, duration || pendingSeek);
      progress = audio.currentTime;
      pendingSeek = 0;
    }
  }
  function timeupdate() {
    if (!audio || sourceId !== current?.id || audio.readyState < 1 || pendingSeek > 0) return;
    progress = audio.currentTime;
    if (Date.now() - lastSaved > 5000) {
      persist();
      lastSaved = Date.now();
    }
  }
  function seek(value: number) {
    progress = value;
    if (audio && sourceId === current?.id && audio.readyState >= 1) {
      audio.currentTime = value;
      pendingSeek = 0;
    } else pendingSeek = value;
    persist();
  }
  function setVolume(value: number) {
    volume = value;
    if (audio) audio.volume = value;
    persist();
  }
  async function open(tab: 'now' | 'list' = 'now') {
    startMusic?.();
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    view = tab;
    minimized = false;
    expanded = true;
    await tick();
    if (dialog && !dialog.open) dialog.showModal();
  }
  function close() {
    dialog?.close();
  }
  function closed() {
    expanded = false;
    if (opener?.isConnected) opener.focus();
  }
  async function retry() {
    if (error && current) {
      pendingSeek = progress;
      playbackGeneration++;
      sourceId = null;
      await tick();
      await playCurrent();
    } else {
      await load(failedPlaylistId ?? playlistId);
      if (catalogError) await loadCatalog();
    }
  }
  async function loadCatalog() {
    const generation = ++catalogGeneration;
    catalogRequest?.abort();
    catalogRequest = new AbortController();
    try {
      const response = await fetch('/api/music/playlists', { signal: catalogRequest.signal });
      const body: unknown = await response.json();
      if (!response.ok) throw new Error(playlistFailureMessage(body));
      const incoming = parsePlaylistsResponse(body);
      if (generation !== catalogGeneration) return false;
      playlists = incoming;
      catalogError = '';
      return true;
    } catch {
      if (generation !== catalogGeneration) return false;
      catalogError = '歌单暂不可用，仍可尝试随心听。';
      return false;
    }
  }
  function audioError() {
    if (activePlaybackGeneration !== playbackGeneration || sourceId !== current?.id) return;
    buffering = false;
    playing = false;
    error = '曲目暂不可播放，请重试或换一首';
  }
  function dock(node: HTMLElement) {
    const original = node.parentElement;
    const media = window.matchMedia('(max-width:760px)');
    const place = () => {
      const target = media.matches ? document.body : document.getElementById('music-sidebar-slot');
      (target ?? original)?.appendChild(node);
    };
    place();
    media.addEventListener('change', place);
    return {
      destroy() {
        media.removeEventListener('change', place);
        node.remove();
      }
    };
  }
  afterNavigate(() => {
    if (dialog?.open) close();
  });
  onMount(() => {
    let saved = null;
    let preferredId = RANDOM_PLAYLIST_ID;
    try {
      saved = readMusicState(localStorage.getItem(MUSIC_STORAGE_KEY));
      const rawPreferences = localStorage.getItem(MUSIC_PREFERENCES_KEY);
      const preferences = readMusicPreferences(rawPreferences);
      preferredId = preferences.playlistId;
      volume = rawPreferences ? preferences.volume : (saved?.volume ?? 1);
    } catch {
      /* Continue without saved state. */
    }
    if (saved) {
      pendingSeek = saved.progress;
      progress = saved.progress;
      current = saved.track;
    }
    ready = true;
    let started = false;
    startMusic = () => {
      if (started || !ready) return;
      started = true;
      artworkReady = true;
      // A saved queue can be requested immediately: the server validates its public visibility.
      // Waiting for the catalog here adds a full upstream round trip before any cover can load.
      void loadCatalog();
      const initial = load(preferredId);
      const generation = requestGeneration;
      void initial.then((loaded) => {
        if (!loaded && preferredId !== RANDOM_PLAYLIST_ID && ready && generation === requestGeneration)
          return load(RANDOM_PLAYLIST_ID);
      });
    };
    const cancelStartup = afterPageLoad(() => startMusic?.());
    const externalOpen = () => void open();
    window.addEventListener('music:open', externalOpen);
    window.addEventListener('pagehide', persist);
    return () => {
      persist();
      ready = false;
      cancelStartup();
      startMusic = undefined;
      catalogGeneration++;
      catalogRequest?.abort();
      requestGeneration++;
      queueRequest?.abort();
      window.removeEventListener('music:open', externalOpen);
      window.removeEventListener('pagehide', persist);
    };
  });
</script>

{#if current}
  <audio
    bind:this={audio}
    src={sourceId === current.id ? current.streamUrl : undefined}
    {volume}
    preload="none"
    onloadedmetadata={metadata}
    ontimeupdate={timeupdate}
    onplay={() => {
      playing = true;
      persist();
    }}
    onpause={() => {
      playing = false;
      persist();
    }}
    onwaiting={() => (buffering = true)}
    oncanplay={() => (buffering = false)}
    use:onElementError={audioError}
    onended={next}
  ></audio>
{/if}
{#snippet artwork(track: Track | undefined, large = false)}
  <span class="artwork" class:large>
    {#if artworkReady && track?.coverUrl && failedCover !== track.coverUrl}<img
        src={track.coverUrl}
        alt=""
        width="160"
        height="160"
        use:onElementError={() => (failedCover = track.coverUrl ?? '')}
      />{:else}<span class="disc"><NavIcon name="music" size={large ? 36 : 18} /></span>{/if}
  </span>
{/snippet}
<section use:dock class="music-player" class:minimized aria-label="音乐播放器">
  <div class="compact-player">
    <button
      class="song-entry"
      type="button"
      aria-label={`展开播放器：${current?.title ?? '音乐空间'}`}
      aria-expanded={expanded}
      onclick={() => void open()}
    >
      {@render artwork(current)}<span class="compact-copy"
        ><span class="music-kicker">音乐空间</span><strong
          >{current?.title ?? (loading ? '正在读取音乐…' : '听一首喜欢的歌')}</strong
        ><small>{displayError || current?.artist || '随时播放，陪伴阅读'}</small></span
      >
    </button>
    <button
      class="icon-button play-button"
      type="button"
      disabled={!current}
      aria-label={playing ? '暂停当前曲目' : '播放当前曲目'}
      onclick={toggle}><NavIcon name={playing ? 'pause' : 'play'} size={18} /></button
    >
    <button class="icon-button list-button" type="button" aria-label="打开歌曲列表" onclick={() => void open('list')}
      ><NavIcon name="list" size={19} /></button
    >
    <button
      class="icon-button minimize-button"
      type="button"
      aria-label={minimized ? '展开迷你播放器' : '缩小迷你播放器'}
      onclick={() => (minimized = !minimized)}><NavIcon name={minimized ? 'music' : 'collapse'} size={17} /></button
    >
  </div>
  <div class="compact-footer">
    <span>{playing ? (buffering ? '缓冲中…' : '正在播放') : '给阅读一点背景音乐'}</span><button
      type="button"
      onclick={() => void open('list')}>歌曲列表 <span>{tracks.length || '—'}</span></button
    >
  </div>
</section>
<dialog
  bind:this={dialog}
  use:trapFocus
  class="player-dialog"
  aria-label="音乐空间"
  onclose={closed}
  oncancel={() => (expanded = false)}
  onclick={(e) => {
    if (e.target === dialog) {
      const box = dialog.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) close();
    }
  }}
>
  <div class="sheet-handle" aria-hidden="true"></div>
  <header class="panel-header">
    <div>
      <span class="music-kicker">LISTENING ROOM</span>
      <h2>音乐空间</h2>
    </div>
    <button class="icon-button" type="button" aria-label="收起音乐播放器" onclick={close}
      ><NavIcon name="close" size={20} /></button
    >
  </header>
  <div class="player-tabs" role="group" aria-label="播放器视图">
    <button class:active={view === 'now'} type="button" aria-pressed={view === 'now'} onclick={() => (view = 'now')}
      >正在播放</button
    ><button class:active={view === 'list'} type="button" aria-pressed={view === 'list'} onclick={() => (view = 'list')}
      >歌曲列表 <span>{tracks.length}</span></button
    >
  </div>
  <div class="playlist-picker">
    <label for="music-playlist">选择歌单</label>
    <Select
      id="music-playlist"
      value={playlistChoice}
      aria-label="选择歌单"
      onchange={(event) => void load(event.currentTarget.value)}
    >
      {#each playlists as playlist (playlist.id)}<option value={playlist.id}
          >{playlist.name}{playlist.songCount !== undefined ? ` · ${playlist.songCount} 首` : ''}</option
        >{/each}
    </Select>
    {#if catalogError}<p class="playlist-hint" role="status">
        {catalogError} <button type="button" onclick={() => void loadCatalog()}>重试歌单</button>
      </p>{/if}
    {#if loading}<p class="playlist-hint" role="status">正在切换歌单…</p>{:else if current && index < 0}<p
        class="playlist-hint"
      >
        当前曲目继续播放，下一首进入所选歌单。
      </p>{/if}
  </div>
  {#if view === 'now'}
    <div class="now-playing">
      {@render artwork(current, true)}
      <h3>{current?.title ?? '听一首喜欢的歌'}</h3>
      <p class="artist">
        {current?.artist ?? '从歌曲列表中选择一首'}{#if current?.album}<span> · {current.album}</span>{/if}
      </p>
      <div class="timeline">
        <input
          aria-label="播放进度"
          type="range"
          disabled={!current || !total}
          min="0"
          max={total || 1}
          step="1"
          value={Math.min(progress, total || progress)}
          oninput={(e) => seek(Number(e.currentTarget.value))}
        />
        <div><span>{formatTime(progress)}</span><span>{formatTime(total)}</span></div>
      </div>
      <div class="controls">
        <button class="icon-button" type="button" disabled={!current} aria-label="上一首" onclick={previous}
          ><NavIcon name="previous" size={22} /></button
        ><button
          class="icon-button main-play"
          type="button"
          disabled={!current}
          aria-label={playing ? '暂停' : '播放'}
          onclick={toggle}><NavIcon name={playing ? 'pause' : 'play'} size={25} /></button
        ><button class="icon-button" type="button" disabled={!current} aria-label="下一首" onclick={next}
          ><NavIcon name="next" size={22} /></button
        >
      </div>
      {#if buffering}<p class="player-status" role="status">正在缓冲…</p>{/if}
      <label class="volume"
        ><NavIcon name="volume" size={18} /><span class="sr-only">音量</span><input
          aria-label="音量"
          type="range"
          min="0"
          max="1"
          step=".01"
          value={volume}
          oninput={(e) => setVolume(Number(e.currentTarget.value))}
        /><span>{Math.round(volume * 100)}%</span></label
      >
    </div>
  {:else}
    <label class="search-label" for="music-search">查找歌曲</label>
    <div class="music-search">
      <NavIcon name="search" size={17} /><input
        id="music-search"
        type="search"
        bind:value={query}
        placeholder="歌名、歌手或专辑"
      />
    </div>
    {#if loading}<p class="player-status" role="status">正在读取歌曲…</p>{/if}
    <ol class="track-list">
      {#each filtered as track (track.id)}<li>
          <button
            type="button"
            class:current={track.id === current?.id}
            aria-current={track.id === current?.id ? 'true' : undefined}
            onclick={() => void choose(tracks.findIndex((item) => item.id === track.id))}
            ><span class="track-indicator"
              ><NavIcon name={track.id === current?.id ? 'music' : 'play'} size={16} /></span
            ><span class="track-copy"
              ><strong>{track.title}</strong><small
                >{track.artist}{#if track.album}
                  · {track.album}{/if}</small
              ></span
            ><span class="track-duration">{formatTime(track.duration ?? 0)}</span></button
          >
        </li>{/each}
    </ol>
    {#if !loading && !playlistError && !filtered.length}<p class="player-status" role="status">
        {query ? '没有找到匹配的歌曲，试试其他关键词。' : '暂无歌曲。'}
      </p>{/if}
  {/if}
  {#if displayError}<div class="player-error" role="alert">
      <span>{displayError}</span><button type="button" onclick={retry}>重试</button>
    </div>{/if}
  <p class="panel-note">收起面板后，音乐仍会继续播放。</p>
</dialog>

<style>
  .playlist-picker {
    display: grid;
    gap: 6px;
    padding: 0 24px 14px;
    min-width: 0;
  }
  .playlist-picker label {
    font: 0.8rem/1.5 var(--font-display);
    margin: 0;
    color: var(--muted);
  }
  .playlist-picker :global(select) {
    min-width: 0;
    width: 100%;
    max-width: 100%;
    font-family: var(--font-display);
  }
  .playlist-hint {
    margin: 0;
    font: 0.75rem/1.5 var(--font-display);
    color: var(--muted);
  }
  .playlist-hint button {
    font: inherit;
    color: var(--focus);
    min-height: 44px;
  }
  .music-player,
  .player-dialog {
    font-family: var(--font-display);
    color: var(--text);
    background: var(--content-card);
    border: 1px solid var(--card-line);
    border-radius: 18px;
    box-shadow: 0 5px 18px #17233b0d;
  }
  .music-player {
    margin-top: 14px;
    min-width: 0;
    padding: 12px;
  }
  .compact-player {
    display: flex;
    align-items: center;
    gap: 3px;
  }
  .song-entry {
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1;
    text-align: left;
    border: 0;
    background: none;
    padding: 0;
    color: inherit;
    cursor: pointer;
  }
  .artwork {
    display: grid;
    place-items: center;
    flex: none;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    overflow: hidden;
    background: color-mix(in srgb, var(--primary) 10%, transparent);
    color: var(--primary);
  }
  .artwork img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .disc {
    width: 80%;
    height: 80%;
    display: grid;
    place-items: center;
    border: 1px solid color-mix(in srgb, var(--primary) 25%, transparent);
    border-radius: 50%;
  }
  .compact-copy {
    display: block;
    min-width: 0;
  }
  .music-kicker {
    display: block;
    color: var(--primary);
    font-size: 0.625rem;
    letter-spacing: 0.12em;
    line-height: 1.5;
  }
  .compact-copy strong,
  .compact-copy small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .compact-copy strong {
    font-size: 0.8rem;
    font-weight: 600;
    margin-top: 2px;
  }
  .compact-copy small {
    color: var(--muted);
    font-size: 0.6875rem;
    margin-top: 2px;
  }
  .icon-button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .icon-button:hover {
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 8%, transparent);
  }
  .icon-button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .play-button {
    color: var(--primary);
    background: color-mix(in srgb, var(--primary) 10%, transparent);
  }
  .list-button,
  .minimize-button {
    display: none;
  }
  .compact-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    border-top: 1px solid var(--card-line);
    margin-top: 12px;
    padding-top: 7px;
    font-size: 0.6875rem;
    color: var(--muted);
  }
  .compact-footer button {
    min-height: 36px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--primary);
    cursor: pointer;
    font: inherit;
  }
  .compact-footer button span {
    margin-left: 4px;
    opacity: 0.7;
  }
  .player-dialog {
    position: fixed;
    width: min(400px, calc(100vw - 32px));
    max-height: min(85dvh, 720px);
    margin: auto;
    padding: 20px;
    overflow: auto;
  }
  .player-dialog::backdrop {
    background: #10162666;
    backdrop-filter: blur(3px);
  }
  .panel-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .panel-header h2 {
    margin: 4px 0 0;
    font-size: 1.05rem;
    font-weight: 600;
  }
  .player-tabs {
    display: flex;
    gap: 6px;
    background: color-mix(in srgb, var(--primary) 6%, transparent);
    padding: 4px;
    border-radius: 12px;
    margin: 18px 0;
  }
  .player-tabs button {
    flex: 1;
    border: 0;
    border-radius: 9px;
    background: none;
    min-height: 40px;
    padding: 7px 8px;
    color: var(--muted);
    font: 0.8125rem/1.4 var(--font-display);
    cursor: pointer;
  }
  .player-tabs button.active {
    background: var(--content-card);
    color: var(--primary);
    box-shadow: 0 2px 6px #17233b0a;
  }
  .player-tabs button span {
    font-size: 0.6875rem;
    margin-left: 4px;
    opacity: 0.7;
  }
  .now-playing {
    text-align: center;
  }
  .artwork.large {
    width: 140px;
    height: 140px;
    margin: 22px auto 18px;
    border-radius: 24px;
    box-shadow: 0 12px 30px color-mix(in srgb, var(--primary) 12%, transparent);
  }
  .now-playing h3 {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .artist {
    margin: 7px 0;
    color: var(--muted);
    font-size: 0.75rem;
    line-height: 1.6;
  }
  .timeline {
    margin-top: 12px;
  }
  .timeline > div {
    display: flex;
    justify-content: space-between;
    color: var(--muted);
    font-size: 0.6875rem;
    margin-top: -3px;
  }
  input[type='range'] {
    display: block;
    width: 100%;
    min-width: 0;
    min-height: 36px;
    padding: 0;
    border: 0;
    background: transparent;
    accent-color: var(--primary);
    cursor: pointer;
    box-shadow: none;
  }
  .controls {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 26px;
    margin: 14px 0;
  }
  .controls .main-play {
    width: 58px;
    height: 58px;
    background: var(--primary);
    color: var(--on-primary);
    box-shadow: 0 5px 14px color-mix(in srgb, var(--primary) 22%, transparent);
  }
  .volume {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 12px auto 0;
    max-width: 240px;
    min-height: 44px;
    padding: 0;
    color: var(--muted);
    font-size: 0.6875rem;
  }
  .volume input {
    flex: 1;
    width: 100px;
  }
  .volume > span:last-child {
    min-width: 30px;
  }
  .search-label {
    display: block;
    font-size: 0.75rem;
    color: var(--muted);
    margin-bottom: 7px;
  }
  .music-search {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border: 1px solid var(--card-line);
    border-radius: 10px;
    color: var(--muted);
  }
  .music-search input {
    min-width: 0;
    width: 100%;
    border: 0;
    min-height: 44px;
    padding: 8px 0;
    background: none;
    color: var(--text);
    box-shadow: none;
    font-size: 0.875rem;
  }
  .track-list {
    list-style: none;
    margin: 12px -6px 0;
    padding: 0;
    max-height: 350px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .track-list li button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 60px;
    padding: 9px 8px;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .track-list li button.current,
  .track-list li button:hover {
    background: color-mix(in srgb, var(--primary) 8%, transparent);
  }
  .track-indicator {
    display: grid;
    place-items: center;
    width: 28px;
    flex: none;
    color: var(--primary);
  }
  .track-copy {
    min-width: 0;
    flex: 1;
  }
  .track-copy strong,
  .track-copy small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .track-copy strong {
    font-size: 0.8125rem;
    font-weight: 500;
  }
  .track-copy small {
    font-size: 0.6875rem;
    color: var(--muted);
    margin-top: 4px;
  }
  .track-duration {
    font-size: 0.6875rem;
    color: var(--muted);
  }
  .player-error {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 10px;
    background: color-mix(in srgb, var(--primary) 7%, transparent);
    border-radius: 10px;
    font-size: 0.75rem;
    margin-top: 10px;
  }
  .player-error button {
    border: 0;
    background: none;
    min-height: 44px;
    color: var(--primary);
    white-space: nowrap;
    cursor: pointer;
  }
  .player-status,
  .panel-note {
    font-size: 0.75rem;
    color: var(--muted);
    text-align: center;
    line-height: 1.6;
  }
  .panel-note {
    font-size: 0.6875rem;
    margin: 14px 0 0;
  }
  .sheet-handle {
    display: none;
  }
  :global(body:has(.player-dialog[open])) {
    overflow: hidden;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  @media (max-width: 760px) {
    .music-player {
      position: fixed;
      z-index: 70;
      inset: auto 10px calc(10px + env(safe-area-inset-bottom));
      margin: 0;
      padding: 7px 8px;
      border-radius: 18px;
      box-shadow: 0 5px 24px #17233b26;
    }
    .compact-player {
      gap: 2px;
    }
    .artwork {
      width: 40px;
      height: 40px;
      border-radius: 11px;
    }
    .compact-copy .music-kicker {
      display: none;
    }
    .compact-copy strong {
      font-size: 0.8125rem;
    }
    .compact-copy small {
      font-size: 0.6875rem;
    }
    .list-button,
    .minimize-button {
      display: grid;
    }
    .compact-footer {
      display: none;
    }
    .minimize-button {
      width: 44px;
      min-width: 44px;
    }
    .music-player.minimized {
      left: auto;
      width: auto;
      border-radius: 999px;
      padding: 5px;
    }
    .minimized .compact-copy,
    .minimized .list-button,
    .minimized .song-entry {
      display: none;
    }
    .player-dialog {
      inset: auto 0 0;
      width: 100%;
      max-width: none;
      max-height: 88dvh;
      margin: 0;
      border-radius: 24px 24px 0 0;
      border-bottom: 0;
      padding: 10px 20px calc(18px + env(safe-area-inset-bottom));
      box-sizing: border-box;
    }
    .sheet-handle {
      display: block;
      width: 34px;
      height: 4px;
      border-radius: 99px;
      margin: 0 auto 12px;
      background: var(--line);
    }
    .artwork.large {
      width: 120px;
      height: 120px;
      margin: 16px auto;
    }
    .player-tabs button {
      min-height: 44px;
    }
    .track-list {
      max-height: 45dvh;
    }
    input[type='range'] {
      min-height: 44px;
    }
  }
</style>
