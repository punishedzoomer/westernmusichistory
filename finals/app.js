// Western Music History Finals Revision App Logic (Concert Hall Modern + Lucide SVG Icons)
(function () {
  const TRACKS = window.LISTENING_TRACKS || [];
  const TRAPS = window.TRAP_GROUPS || [];
  const SLIDES = window.FULL_SLIDE_DECKS || { ppt3: [], ppt4: [] };
  const THEORY_QS = window.THEORY_QUESTIONS || [];
  const ico = (name, size, cls) => (window.icon ? window.icon(name, size, cls) : "");

  const LOCAL_AUDIO_IDS = new Set([]);

  function escHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function formatRichText(str) {
    if (!str) return "";
    return escHtml(str)
      .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code style='font-family:var(--font-mono);font-size:12px;background:var(--bg-elevated);padding:1px 5px;border-radius:4px;'>$1</code>");
  }

  // Theme State (Light / Dark)
  const THEME_KEY = "wmh_finals_theme_v1";
  function applyTheme(theme) {
    const resolved = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = resolved;
    const btn = document.getElementById("btn-theme-toggle");
    if (btn) {
      btn.innerHTML = resolved === "dark"
        ? `${ico("sun", 14)} Light`
        : `${ico("moon", 14)} Dark`;
    }
    try {
      localStorage.setItem(THEME_KEY, resolved);
    } catch (e) {}
  }

  function initTheme() {
    let saved = "light";
    try {
      saved = localStorage.getItem(THEME_KEY) || "light";
    } catch (e) {}
    applyTheme(saved);
    const btn = document.getElementById("btn-theme-toggle");
    if (btn) {
      btn.addEventListener("click", () => {
        const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        applyTheme(next);
      });
    }
  }

  // Persistent Mastery State in localStorage (separate namespace from Midterm)
  const STORAGE_KEY = "wmh_finals_2026_state_v1";
  let state = {
    trackStatus: {},
    listeningCorrect: 0,
    listeningTotal: 0,
    theoryCorrect: 0,
    theoryTotal: 0,
    missedTheoryIds: []
  };

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        state = Object.assign(state, parsed);
      }
    } catch (e) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
    updateHeaderStats();
  }

  // YouTube IFrame Player API + Local HTML5 <audio> Bypass Engine
  let ytPlayer = null;
  let ytReady = false;
  let currentTrack = TRACKS[0] || null;
  let currentStartSec = 0;
  let currentDropMode = "cue";
  let isBlindMode = true;
  let isPlaying = false;
  let hasLoadedVideoOnce = false;
  let pendingPlayRequest = null;
  let usingLocalAudio = false;
  let isScrubbing = false;

  // Library Master-Detail Split View state
  let selectedLibraryTrackId = TRACKS[0] ? TRACKS[0].id : 1;
  let filteredLibraryTracks = TRACKS.slice();

  // Continuous Category-Scoped Playlist & Looping State
  let activePlaylistCategory = "all";
  let isLoopPlaylist = true;
  let activePlaylistQueue = TRACKS.slice();

  const CATEGORY_MAP = {
    "all": { label: "All", getTracks: () => TRACKS.slice() },
    "era:Romantic": { label: "Romantic", getTracks: () => TRACKS.filter((t) => t.era === "Romantic") },
    "era:Opera": { label: "Opera", getTracks: () => TRACKS.filter((t) => t.era === "Opera") },
    "era:Nationalism": { label: "Nationalism", getTracks: () => TRACKS.filter((t) => t.era === "Nationalism") },
    "era:LateRomantic": { label: "Late Romantic", getTracks: () => TRACKS.filter((t) => t.era === "LateRomantic") },
    "era:Impressionism": { label: "Impressionism", getTracks: () => TRACKS.filter((t) => t.era === "Impressionism") },
    "era:Modern": { label: "20th C. Modern", getTracks: () => TRACKS.filter((t) => t.era === "Modern") },
    "comp:EarlyGerman": { label: "Schubert–Mendelssohn", getTracks: () => TRACKS.filter((t) => t.id >= 1 && t.id <= 5) },
    "comp:Virtuoso": { label: "Chopin, Liszt, Berlioz, Brahms", getTracks: () => TRACKS.filter((t) => t.id >= 8 && t.id <= 15) },
    "comp:French19": { label: "Saint-Saëns & Offenbach", getTracks: () => TRACKS.filter((t) => t.id >= 16 && t.id <= 19) },
    "comp:ItalianOpera": { label: "Bizet, Verismo, Verdi, Puccini", getTracks: () => TRACKS.filter((t) => t.id >= 20 && t.id <= 27) },
    "comp:Russian": { label: "Russian Masters", getTracks: () => TRACKS.filter((t) => [32, 33, 34, 35, 36, 37, 38, 39, 52, 53, 57].includes(t.id)) },
    "comp:WagnerStrauss": { label: "Wagner, Mahler, Strauss", getTracks: () => TRACKS.filter((t) => t.id >= 40 && t.id <= 45) },
    "comp:French20American": { label: "Debussy, Ravel, Gershwin", getTracks: () => TRACKS.filter((t) => [48, 49, 50, 51, 55, 56].includes(t.id)) },
    "genre:Piano": { label: "Solo Piano", getTracks: () => TRACKS.filter((t) => [3, 4, 8, 9, 10, 11, 12, 48, 51].includes(t.id)) },
    "genre:Concerto": { label: "Concertos", getTracks: () => TRACKS.filter((t) => [5, 29, 31, 34, 38, 39, 55].includes(t.id)) },
    "genre:Symphony": { label: "Symphonies & Tone Poems", getTracks: () => TRACKS.filter((t) => [7, 13, 14, 17, 18, 19, 23, 28, 30, 32, 33, 35, 37, 42, 43, 49, 50, 52, 53].includes(t.id)) },
    "genre:Vocal": { label: "Vocal & Opera", getTracks: () => TRACKS.filter((t) => [1, 2, 20, 21, 22, 24, 25, 26, 27, 41, 45, 56].includes(t.id)) },
    "genre:Dance": { label: "Waltzes & Dances", getTracks: () => TRACKS.filter((t) => [15, 36, 44, 45, 54, 57, 58].includes(t.id)) },
    "genre:Strings": { label: "Solo Strings & Guitar", getTracks: () => TRACKS.filter((t) => [5, 6, 16, 31, 46, 47].includes(t.id)) },
    "traps": { label: "Traps", getTracks: () => TRACKS.filter((t) => !!t.trapGroup) },
    "timestamps": { label: "Timestamp-Cued", getTracks: () => TRACKS.filter((t) => t.cueStart > 0 || t.id === 39) },
    "unmastered": {
      label: "Unmastered",
      getTracks: () => {
        const p = TRACKS.filter((t) => state.trackStatus[t.id] !== "mastered");
        return p.length ? p : TRACKS.slice();
      }
    },
    "flagged": {
      label: "Flagged",
      getTracks: () => {
        const p = TRACKS.filter((t) => state.trackStatus[t.id] === "confused" || state.trackStatus[t.id] === "review");
        return p.length ? p : TRACKS.slice();
      }
    }
  };

  function updatePlaylistCounter() {
    const counterEl = document.getElementById("deck-playlist-counter");
    if (!counterEl || !currentTrack) return;
    const total = activePlaylistQueue.length;
    const idx = activePlaylistQueue.findIndex((t) => t.id === currentTrack.id);
    const catObj = CATEGORY_MAP[activePlaylistCategory] || { label: "Selection" };
    const posLabel = idx >= 0 ? `${idx + 1} of ${total}` : `- of ${total}`;
    counterEl.textContent = `${posLabel} · ${catObj.label}${isLoopPlaylist ? " · Loop" : ""}`;
  }

  function setDeckCategory(categoryKey, andPlay = false) {
    activePlaylistCategory = categoryKey;
    const catObj = CATEGORY_MAP[categoryKey] || CATEGORY_MAP["all"];
    activePlaylistQueue = catObj.getTracks();
    if (!activePlaylistQueue.length) activePlaylistQueue = TRACKS.slice();

    const deckCatSelect = document.getElementById("deck-category-select");
    if (deckCatSelect && deckCatSelect.value !== categoryKey) {
      deckCatSelect.value = categoryKey;
    }

    const quizPoolSelect = document.getElementById("quiz-pool-filter");
    if (quizPoolSelect && Array.from(quizPoolSelect.options).some((o) => o.value === categoryKey)) {
      quizPoolSelect.value = categoryKey;
    }

    const inCategory = currentTrack && activePlaylistQueue.some((t) => t.id === currentTrack.id);
    if (!inCategory) {
      const target = activePlaylistQueue[0];
      currentTrack = target;
      if (andPlay || isPlaying) {
        playTrack(target, currentDropMode, isBlindMode);
      } else {
        updateDeckLabels(currentDropMode, target.cueStart || 0);
      }
    }

    updatePlaylistCounter();
    syncPlayPauseButtons();
  }

  function toggleLoopPlaylist() {
    isLoopPlaylist = !isLoopPlaylist;
    const loopBtn = document.getElementById("btn-toggle-loop");
    if (loopBtn) {
      loopBtn.innerHTML = isLoopPlaylist
        ? `${ico("repeat", 13)} Loop`
        : `${ico("repeat", 13)} Off`;
      loopBtn.classList.toggle("btn-gold", isLoopPlaylist);
    }
    updatePlaylistCounter();
  }

  function advanceToNextTrack({ delta = 1, autoPlay = true, manual = false } = {}) {
    if (!activePlaylistQueue || !activePlaylistQueue.length) {
      activePlaylistQueue = TRACKS.slice();
    }

    const curIdx = currentTrack ? activePlaylistQueue.findIndex((t) => t.id === currentTrack.id) : -1;
    let nextIdx = 0;

    if (curIdx === -1) {
      nextIdx = delta >= 0 ? 0 : activePlaylistQueue.length - 1;
    } else {
      if (!isLoopPlaylist && !manual && curIdx + delta >= activePlaylistQueue.length) {
        isPlaying = false;
        syncPlayPauseButtons();
        return;
      }
      nextIdx = (curIdx + delta + activePlaylistQueue.length) % activePlaylistQueue.length;
    }

    const nextTrack = activePlaylistQueue[nextIdx];
    if (!nextTrack) return;

    currentTrack = nextTrack;
    updatePlaylistCounter();

    const activeSection = document.querySelector(".view-section.active");
    const activeId = activeSection ? activeSection.id : "";
    if (activeId === "view-blind-quiz" && typeof setupListeningQuestionForTrack === "function") {
      setupListeningQuestionForTrack(nextTrack, false);
    }

    if (autoPlay) {
      playTrack(nextTrack, currentDropMode, isBlindMode);
    } else {
      updateDeckLabels(currentDropMode, nextTrack.cueStart || 0);
      syncPlayPauseButtons();
    }

    if (activeId === "view-library" && typeof window.selectLibraryTrack === "function") {
      window.selectLibraryTrack(nextTrack.id, false);
    }
  }

  function handleTrackPlaybackEnded() {
    if (!isLoopPlaylist) return;
    advanceToNextTrack({ delta: 1, autoPlay: true, manual: false });
  }

  const localAudio = new Audio();
  localAudio.preload = "auto";
  localAudio.addEventListener("play", function () {
    if (usingLocalAudio) {
      isPlaying = true;
      syncPlayPauseButtons();
      updateLiveTimers();
    }
  });
  localAudio.addEventListener("pause", function () {
    if (usingLocalAudio) {
      isPlaying = false;
      syncPlayPauseButtons();
      updateLiveTimers();
    }
  });
  localAudio.addEventListener("ended", function () {
    if (usingLocalAudio) {
      isPlaying = false;
      syncPlayPauseButtons();
      updateLiveTimers();
      handleTrackPlaybackEnded();
    }
  });

  function resolveAudioCacheSrc(ytId) {
    const isStatic = window.location.protocol === "file:" || window.location.hostname.endsWith("github.io");
    if (!isStatic) {
      return `/api/audio?id=${encodeURIComponent(ytId)}`;
    }
    const cleanId = (ytId || "").replace(/^_+/, "");
    return `audio_cache/${encodeURIComponent(cleanId || ytId)}.m4a`;
  }

  localAudio.addEventListener("error", function () {
    if (usingLocalAudio && currentTrack) {
      const cleanId = (currentTrack.ytId || "").replace(/^_+/, "");
      const altSrc = `audio_cache/${encodeURIComponent(cleanId)}.m4a`;
      if (localAudio.src && !localAudio.src.endsWith(altSrc)) {
        localAudio.src = altSrc;
        localAudio.load();
        localAudio.play().catch(function () {});
        return;
      }
      if (currentTrack.origYtId) {
        const origSrc = `audio_cache/${encodeURIComponent(currentTrack.origYtId)}.m4a`;
        if (localAudio.src && !localAudio.src.endsWith(origSrc)) {
          localAudio.src = origSrc;
          localAudio.load();
          localAudio.play().catch(function () {});
        }
      }
    }
  });

  function playViaLocalAudio(ytId, startSec) {
    usingLocalAudio = true;
    hasLoadedVideoOnce = true;
    if (ytReady && ytPlayer && typeof ytPlayer.pauseVideo === "function") {
      try { ytPlayer.pauseVideo(); } catch (e) {}
    }

    const targetSrc = resolveAudioCacheSrc(ytId);

    const subEl = document.getElementById("deck-sub");
    if (subEl && !isBlindMode && currentTrack) {
      subEl.textContent = `${currentTrack.era} · ${currentTrack.genre} · Direct Audio (${formatTime(startSec)})`;
    }

    if (!localAudio.src || !localAudio.src.endsWith(targetSrc)) {
      localAudio.src = targetSrc;
      localAudio.load();
      try { localAudio.currentTime = startSec || 0; } catch (e) {}
      const p = localAudio.play();
      if (p !== undefined) {
        p.catch(function () {});
      }
    } else {
      try { localAudio.currentTime = startSec || 0; } catch (e) {}
      const p = localAudio.play();
      if (p !== undefined) {
        p.catch(function () {});
      }
    }

    updateBlindCurtain();
    syncPlayPauseButtons();
  }

  window.onYouTubeIframeAPIReady = function () {
    ytPlayer = new YT.Player("yt-player", {
      height: "180",
      width: "320",
      videoId: currentTrack ? currentTrack.ytId : "JS91p-vmSf0",
      playerVars: {
        autoplay: 0,
        controls: 1,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        origin: window.location.origin
      },
      events: {
        onReady: function () {
          ytReady = true;
          if (pendingPlayRequest) {
            const req = pendingPlayRequest;
            pendingPlayRequest = null;
            playTrack(req.track, req.mode, req.blind);
          }
        },
        onStateChange: function (event) {
          if (usingLocalAudio) return;
          if (event.data === 0) {
            isPlaying = false;
            syncPlayPauseButtons();
            updateLiveTimers();
            handleTrackPlaybackEnded();
            return;
          }
          isPlaying = event.data === 1;
          syncPlayPauseButtons();
          updateLiveTimers();
        },
        onError: function (event) {
          if ((event.data === 101 || event.data === 150 || event.data === 2) && currentTrack) {
            LOCAL_AUDIO_IDS.add(currentTrack.ytId);
            playViaLocalAudio(currentTrack.ytId, currentStartSec);
          }
        }
      }
    });
  };

  const tag = document.createElement("script");
  tag.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(tag);

  function playTrack(track, mode, blind) {
    if (!track) return;
    currentTrack = track;
    currentDropMode = mode || "cue";
    isBlindMode = !!blind;

    if (track.id > 0 && !activePlaylistQueue.some((t) => t.id === track.id)) {
      activePlaylistCategory = "all";
      activePlaylistQueue = TRACKS.slice();
      const deckCatSelect = document.getElementById("deck-category-select");
      if (deckCatSelect) deckCatSelect.value = "all";
      const quizPoolSelect = document.getElementById("quiz-pool-filter");
      if (quizPoolSelect) quizPoolSelect.value = "all";
    }

    let startSec = track.cueStart || 0;
    if (mode === "theme") {
      startSec = track.themeStart || track.cueStart || 0;
    } else if (mode === "random") {
      const [minS, maxS] = track.dropRange || [startSec + 5, startSec + 90];
      startSec = Math.floor(minS + Math.random() * Math.max(10, maxS - minS));
    }
    currentStartSec = startSec;

    updateBlindCurtain();
    updateDeckLabels(currentDropMode, startSec);
    updatePlaylistCounter();
    if (!isBlindMode && track.id > 0) {
      syncInspectorToTrack(track.id, true);
    }

    if (LOCAL_AUDIO_IDS.has(track.ytId)) {
      playViaLocalAudio(track.ytId, startSec);
      return;
    }

    usingLocalAudio = false;
    try { localAudio.pause(); } catch (e) {}
    updateBlindCurtain();

    if (!ytReady || !ytPlayer || typeof ytPlayer.loadVideoById !== "function") {
      pendingPlayRequest = { track, mode: currentDropMode, blind: isBlindMode };
      return;
    }

    hasLoadedVideoOnce = true;
    ytPlayer.loadVideoById({
      videoId: track.ytId,
      startSeconds: startSec
    });

    syncPlayPauseButtons();
  }

  window.toggleTrackPlay = function (trackId, mode, blind) {
    const track = TRACKS.find((t) => t.id === trackId);
    if (!track) return;

    if (currentTrack && currentTrack.id === trackId && hasLoadedVideoOnce) {
      if (!blind) syncInspectorToTrack(trackId, false);
      if (usingLocalAudio) {
        if (localAudio.paused) {
          localAudio.play().catch(function () {});
        } else {
          localAudio.pause();
        }
        return;
      }
      if (ytReady && ytPlayer) {
        const st = ytPlayer.getPlayerState();
        if (st === 1) {
          ytPlayer.pauseVideo();
        } else {
          ytPlayer.playVideo();
        }
        return;
      }
    }

    playTrack(track, mode || "cue", !!blind);
  };

  window.seekRelative = function (deltaSec) {
    if (usingLocalAudio) {
      const cur = localAudio.currentTime || currentStartSec;
      localAudio.currentTime = Math.max(0, cur + deltaSec);
      updateLiveTimers();
      return;
    }
    if (!ytReady || !ytPlayer || typeof ytPlayer.getCurrentTime !== "function") return;
    const cur = ytPlayer.getCurrentTime() || currentStartSec;
    ytPlayer.seekTo(Math.max(0, cur + deltaSec), true);
    updateLiveTimers();
  };

  function seekAbsolute(sec) {
    if (usingLocalAudio) {
      localAudio.currentTime = Math.max(0, sec);
      return;
    }
    if (ytReady && ytPlayer && typeof ytPlayer.seekTo === "function") {
      ytPlayer.seekTo(Math.max(0, sec), true);
    }
  }

  function toggleDeckPlayPause() {
    if (!currentTrack) {
      currentTrack = currentListeningQ ? currentListeningQ.target : TRACKS[0];
    }
    if (usingLocalAudio && hasLoadedVideoOnce) {
      if (localAudio.paused) {
        localAudio.play().catch(function () {});
      } else {
        localAudio.pause();
      }
      return;
    }
    if (!ytReady || !ytPlayer) {
      pendingPlayRequest = { track: currentTrack, mode: currentDropMode, blind: isBlindMode };
      return;
    }
    const st = typeof ytPlayer.getPlayerState === "function" ? ytPlayer.getPlayerState() : -1;
    if (!hasLoadedVideoOnce || st === -1 || st === 5) {
      playTrack(currentTrack, currentDropMode, isBlindMode);
    } else if (st === 1) {
      ytPlayer.pauseVideo();
    } else {
      ytPlayer.playVideo();
    }
  }

  function syncPlayPauseButtons() {
    const mainBtn = document.getElementById("btn-play-pause");
    if (mainBtn) {
      mainBtn.innerHTML = isPlaying ? ico("pause", 17) : ico("play", 17);
    }

    const artBadge = document.getElementById("dock-art-badge");
    if (artBadge) {
      artBadge.classList.toggle("is-playing", isPlaying);
    }

    const waveStatus = document.getElementById("quiz-wave-status");
    if (waveStatus) {
      waveStatus.classList.toggle("is-playing", isPlaying);
    }

    const stageLabel = document.getElementById("quiz-stage-label");
    if (stageLabel) {
      if (isPlaying) {
        stageLabel.textContent = isBlindMode ? "Listening in Progress (Blind Mode)" : `Playing: No. ${currentTrack.id}. ${currentTrack.composer}`;
      } else if (hasLoadedVideoOnce) {
        stageLabel.textContent = isBlindMode ? "Paused — Press Space to resume" : `Paused: No. ${currentTrack.id}. ${currentTrack.composer}`;
      } else {
        stageLabel.textContent = "Ready — Press Play or Space to drop the needle";
      }
    }

    document.querySelectorAll(".track-row").forEach((el) => {
      const tid = Number(el.dataset.id);
      const isCurrent = currentTrack && currentTrack.id === tid && hasLoadedVideoOnce;
      el.classList.toggle("playing", Boolean(isCurrent));
      const playBtn = el.querySelector(".track-row-play");
      if (playBtn) {
        playBtn.innerHTML = isCurrent && isPlaying ? ico("pause", 12) : ico("play", 12);
      }
    });

    const inspPlayBtn = document.getElementById("inspector-play-toggle");
    if (inspPlayBtn) {
      const tid = Number(inspPlayBtn.dataset.id);
      const tObj = TRACKS.find((x) => x.id === tid);
      const isCurrent = currentTrack && currentTrack.id === tid && hasLoadedVideoOnce;
      if (isCurrent && isPlaying) {
        inspPlayBtn.innerHTML = `${ico("pause", 13)} Pause`;
        inspPlayBtn.classList.add("btn-gold");
      } else if (isCurrent && !isPlaying) {
        inspPlayBtn.innerHTML = `${ico("play", 13)} Resume`;
        inspPlayBtn.classList.remove("btn-gold");
      } else {
        inspPlayBtn.innerHTML = `${ico("play", 13)} Play (${formatTime(tObj ? tObj.cueStart : 0)})`;
        inspPlayBtn.classList.remove("btn-gold");
      }
    }

    document.querySelectorAll(".trap-play-toggle").forEach((btn) => {
      const tid = Number(btn.dataset.id);
      const isCurrent = currentTrack && currentTrack.id === tid && hasLoadedVideoOnce;
      if (isCurrent && isPlaying) {
        btn.innerHTML = `${ico("pause", 12)} Pause`;
      } else if (isCurrent && !isPlaying) {
        btn.innerHTML = `${ico("play", 12)} Resume`;
      } else {
        btn.innerHTML = `${ico("play", 12)} Play Cue`;
      }
    });
  }

  function updateLiveTimers() {
    if (!hasLoadedVideoOnce) return;
    let cur = 0;
    let dur = 0;
    if (usingLocalAudio) {
      cur = Math.floor(localAudio.currentTime || 0);
      dur = Math.floor(Number.isFinite(localAudio.duration) ? localAudio.duration : 0);
    } else {
      if (!ytReady || !ytPlayer || typeof ytPlayer.getCurrentTime !== "function") return;
      cur = Math.floor(ytPlayer.getCurrentTime() || 0);
      dur = Math.floor(ytPlayer.getDuration() || 0);
    }
    const timeStr = dur > 0 ? `${formatTime(cur)} / ${formatTime(dur)}` : `${formatTime(cur)}`;
    const stateLabel = isPlaying ? "Playing" : "Paused";

    const curEl = document.getElementById("dock-time-cur");
    const durEl = document.getElementById("dock-time-dur");
    const scrubber = document.getElementById("dock-scrubber");
    if (!isScrubbing) {
      if (curEl) curEl.textContent = formatTime(cur);
      if (durEl) durEl.textContent = dur > 0 ? formatTime(dur) : "0:00";
      if (scrubber) {
        const maxVal = dur > 0 ? dur : Math.max(100, cur + 10);
        scrubber.max = String(maxVal);
        scrubber.value = String(Math.min(cur, maxVal));
        const pct = maxVal > 0 ? Math.min(100, (cur / maxVal) * 100) : 0;
        scrubber.style.setProperty("--progress", `${pct.toFixed(2)}%`);
      }
    }

    document.querySelectorAll("[data-live-badge]").forEach((badge) => {
      const tid = Number(badge.dataset.liveBadge);
      const tObj = TRACKS.find((x) => x.id === tid);
      if (currentTrack && currentTrack.id === tid && hasLoadedVideoOnce) {
        badge.innerHTML = `${ico(isPlaying ? "play" : "pause", 10)} ${stateLabel} · ${timeStr}`;
        badge.style.background = isPlaying ? "var(--green-soft)" : "var(--gold-soft)";
        badge.style.color = isPlaying ? "var(--green)" : "var(--brass)";
        badge.style.display = "inline-flex";
      } else if (tObj && (tObj.cueStart > 0 || tObj.id === 39)) {
        badge.innerHTML = `${ico("clock", 11)} Cue: ${escHtml(tObj.cueNote)}`;
        badge.style.background = "var(--gold-soft)";
        badge.style.color = "var(--brass)";
        badge.style.display = "inline-flex";
      } else {
        badge.style.display = "none";
      }
    });

    const localCard = document.getElementById("local-audio-card");
    if (localCard && usingLocalAudio && currentTrack) {
      const localTitleEl = document.getElementById("local-audio-title");
      if (localTitleEl) {
        localTitleEl.textContent = `No. ${currentTrack.id}. ${currentTrack.composer} — ${currentTrack.title}`;
      }
      const localTimeEl = document.getElementById("local-audio-time");
      if (localTimeEl) {
        localTimeEl.textContent = `${stateLabel} · ${timeStr}`;
      }
    }
  }

  setInterval(updateLiveTimers, 500);

  function formatTime(sec) {
    const n = Number(sec) || 0;
    const m = Math.floor(n / 60);
    const s = Math.floor(n % 60);
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  function updateBlindCurtain() {
    const curtain = document.getElementById("blind-curtain");
    const ytBox = document.querySelector(".yt-box");
    const localCard = document.getElementById("local-audio-card");
    const blindBtn = document.getElementById("btn-toggle-curtain");
    if (blindBtn) {
      blindBtn.classList.toggle("btn-gold", isBlindMode);
      blindBtn.innerHTML = isBlindMode
        ? `${ico("eye-off", 13)} Blind`
        : `${ico("eye", 13)} Shown`;
    }
    if (!curtain || !ytBox) return;
    if (isBlindMode) {
      curtain.classList.remove("hidden");
      ytBox.classList.add("blind-active");
      if (localCard) localCard.classList.add("hidden");
    } else {
      curtain.classList.add("hidden");
      ytBox.classList.remove("blind-active");
      if (localCard) {
        localCard.classList.toggle("hidden", !usingLocalAudio);
      }
    }
  }

  function updateDeckLabels(mode, startSec) {
    const titleEl = document.getElementById("deck-title");
    const subEl = document.getElementById("deck-sub");
    const ytLink = document.getElementById("deck-yt-link");
    const stageSub = document.getElementById("quiz-stage-sub");
    const dockMeta = document.querySelector(".dock-meta");

    if (!currentTrack) return;

    const modeName = mode === "random" ? "Random Drop" : mode === "theme" ? "Main Theme" : "Cue / Opening";

    if (isBlindMode) {
      titleEl.textContent = `Blind Examination Audio (${formatTime(startSec)})`;
      subEl.textContent = `Needle at ${formatTime(startSec)} · ${modeName} — Identify below`;
      if (stageSub) stageSub.textContent = `Needle at ${formatTime(startSec)} (${modeName}) · Video & title concealed`;
      if (dockMeta) {
        dockMeta.classList.remove("clickable");
        dockMeta.removeAttribute("title");
      }
      ytLink.style.display = "none";
    } else {
      const idPrefix = currentTrack.id > 0 ? `No. ${currentTrack.id}. ` : "";
      titleEl.textContent = `${idPrefix}${currentTrack.composer} — ${currentTrack.title}`;
      subEl.textContent = `${currentTrack.era} · ${currentTrack.forces || currentTrack.genre}${currentTrack.cueStart > 0 || currentTrack.id === 39 ? ` · Cue: ${currentTrack.cueNote}` : ""}`;
      if (stageSub) stageSub.textContent = `Revealed: No. ${currentTrack.id}. ${currentTrack.composer} — ${currentTrack.title}`;
      if (dockMeta) {
        if (currentTrack.id > 0) {
          dockMeta.classList.add("clickable");
          dockMeta.setAttribute("title", "Click to open this track's Study Sheet");
        } else {
          dockMeta.classList.remove("clickable");
          dockMeta.removeAttribute("title");
        }
      }
      ytLink.href = `https://www.youtube.com/watch?v=${currentTrack.origYtId || currentTrack.ytId}&t=${startSec}s`;
      ytLink.style.display = "inline-flex";
    }
  }

  function bindDeckControls() {
    document.getElementById("btn-play-pause").addEventListener("click", toggleDeckPlayPause);
    document.getElementById("blind-curtain").addEventListener("click", toggleDeckPlayPause);

    const prevBtn = document.getElementById("btn-prev-track");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        advanceToNextTrack({ delta: -1, autoPlay: true, manual: true });
      });
    }

    const nextBtn = document.getElementById("btn-next-track");
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        advanceToNextTrack({ delta: 1, autoPlay: true, manual: true });
      });
    }

    const loopBtn = document.getElementById("btn-toggle-loop");
    if (loopBtn) {
      loopBtn.addEventListener("click", toggleLoopPlaylist);
    }

    const catSelect = document.getElementById("deck-category-select");
    if (catSelect) {
      catSelect.addEventListener("change", (e) => {
        setDeckCategory(e.target.value, false);
      });
    }

    document.getElementById("btn-replay-cue").addEventListener("click", () => {
      if (!currentTrack) currentTrack = TRACKS[0];
      playTrack(currentTrack, "cue", isBlindMode);
    });

    document.getElementById("btn-jump-theme").addEventListener("click", () => {
      if (!currentTrack) currentTrack = TRACKS[0];
      playTrack(currentTrack, "theme", isBlindMode);
    });

    document.getElementById("btn-random-drop").addEventListener("click", () => {
      if (!currentTrack) currentTrack = TRACKS[0];
      playTrack(currentTrack, "random", isBlindMode);
    });

    document.getElementById("btn-plus-15").addEventListener("click", () => {
      window.seekRelative(15);
    });

    document.getElementById("btn-toggle-curtain").addEventListener("click", () => {
      isBlindMode = !isBlindMode;
      updateBlindCurtain();
      updateDeckLabels(currentDropMode, currentStartSec);
      if (!isBlindMode && currentTrack && currentTrack.id > 0) {
        syncInspectorToTrack(currentTrack.id, false);
      }
      syncPlayPauseButtons();
    });

    const dockMeta = document.querySelector(".dock-meta");
    if (dockMeta) {
      dockMeta.addEventListener("click", () => {
        if (!isBlindMode && currentTrack && currentTrack.id > 0) {
          activateTab("view-library");
          syncInspectorToTrack(currentTrack.id, true);
        }
      });
    }

    const pipBtn = document.getElementById("btn-toggle-pip");
    const pipPop = document.getElementById("pip-popover");
    const pipClose = document.getElementById("btn-pip-close");
    function togglePip(forceOpen) {
      if (!pipPop) return;
      const open = typeof forceOpen === "boolean" ? forceOpen : !pipPop.classList.contains("open");
      pipPop.classList.toggle("open", open);
      if (pipBtn) pipBtn.classList.toggle("btn-primary", open);
    }
    if (pipBtn) pipBtn.addEventListener("click", () => togglePip());
    if (pipClose) pipClose.addEventListener("click", () => togglePip(false));

    const scrubber = document.getElementById("dock-scrubber");
    const curEl = document.getElementById("dock-time-cur");
    if (scrubber) {
      scrubber.addEventListener("mousedown", () => { isScrubbing = true; });
      scrubber.addEventListener("touchstart", () => { isScrubbing = true; }, { passive: true });
      scrubber.addEventListener("input", () => {
        const val = Number(scrubber.value) || 0;
        const maxVal = Number(scrubber.max) || 100;
        const pct = maxVal > 0 ? Math.min(100, (val / maxVal) * 100) : 0;
        scrubber.style.setProperty("--progress", `${pct.toFixed(2)}%`);
        if (curEl) curEl.textContent = formatTime(val);
      });
      scrubber.addEventListener("change", () => {
        const val = Number(scrubber.value) || 0;
        seekAbsolute(val);
        isScrubbing = false;
      });
      window.addEventListener("mouseup", () => { isScrubbing = false; });
      window.addEventListener("touchend", () => { isScrubbing = false; });
    }
  }

  function updateHeaderStats() {
    let mastered = 0, confused = 0, review = 0;
    TRACKS.forEach((t) => {
      const st = state.trackStatus[t.id];
      if (st === "mastered") mastered++;
      else if (st === "confused") confused++;
      else if (st === "review") review++;
    });
    document.getElementById("stat-mastered").textContent = `${mastered} / ${TRACKS.length} Mastered`;
    const barFill = document.getElementById("mastery-bar-fill");
    if (barFill) {
      barFill.style.width = `${TRACKS.length ? Math.round((mastered / TRACKS.length) * 100) : 0}%`;
    }
    document.getElementById("stat-flagged").textContent = `${confused + review} Flagged`;
    const lPct = state.listeningTotal ? Math.round((state.listeningCorrect / state.listeningTotal) * 100) : 0;
    document.getElementById("stat-listen-score").textContent = `Listening: ${state.listeningCorrect}/${state.listeningTotal} (${lPct}%)`;
    const tPct = state.theoryTotal ? Math.round((state.theoryCorrect / state.theoryTotal) * 100) : 0;
    document.getElementById("stat-theory-score").textContent = `Theory: ${state.theoryCorrect}/${state.theoryTotal} (${tPct}%)`;
  }

  // =========================================================================
  // TAB 1: BLIND DROP-THE-NEEDLE LISTENING QUIZ
  // =========================================================================
  let currentListeningQ = null;
  let listeningAnswered = false;

  function getFilteredQuizPool() {
    const filterVal = document.getElementById("quiz-pool-filter").value;
    if (CATEGORY_MAP[filterVal]) {
      const pool = CATEGORY_MAP[filterVal].getTracks();
      if (filterVal === "unmastered" && pool.length < 4) return TRACKS;
      return pool.length ? pool : TRACKS;
    }
    return TRACKS;
  }

  function pickSmartDistractors(targetTrack, count = 3) {
    const others = TRACKS.filter((t) => t.id !== targetTrack.id);
    const sameTrap = others.filter((t) => targetTrack.trapGroup && t.trapGroup === targetTrack.trapGroup);
    const sameComposerOrEra = others.filter(
      (t) =>
        (!targetTrack.trapGroup || t.trapGroup !== targetTrack.trapGroup) &&
        (t.composer === targetTrack.composer || t.era === targetTrack.era)
    );
    const rest = others.filter((t) => !sameTrap.includes(t) && !sameComposerOrEra.includes(t));

    function shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }

    const combined = [...shuffle(sameTrap), ...shuffle(sameComposerOrEra), ...shuffle(rest)];
    return combined.slice(0, count);
  }

  function setupListeningQuestionForTrack(target, autoPlay = true) {
    if (!target) return;
    const distractors = pickSmartDistractors(target, 3);
    const options = [target, ...distractors];
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }

    currentListeningQ = {
      target,
      options,
      correctIndex: options.findIndex((o) => o.id === target.id)
    };
    listeningAnswered = false;

    if (autoPlay) {
      const dropModeEl = document.getElementById("quiz-drop-mode");
      const dropMode = dropModeEl ? dropModeEl.value : "cue";
      playTrack(target, dropMode, true);
    }
    renderListeningQuizCard();
  }

  function startNextListeningQuestion() {
    const pool = getFilteredQuizPool();
    const target = pool[Math.floor(Math.random() * pool.length)];
    setupListeningQuestionForTrack(target, true);
  }

  function renderListeningQuizCard() {
    const container = document.getElementById("listening-quiz-options");
    const feedback = document.getElementById("listening-quiz-feedback");
    feedback.classList.remove("visible");
    container.innerHTML = "";

    if (!currentListeningQ) return;

    currentListeningQ.options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.className = "option-btn";
      btn.innerHTML = `
        <span class="option-num">${idx + 1}</span>
        <div>
          <div style="font-family:var(--font-serif);font-size:15px;font-weight:700;line-height:1.3;">${escHtml(opt.composer)}</div>
          <div style="font-size:13.5px;color:var(--text-body);margin-top:2px;">${escHtml(opt.title)}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;font-family:var(--font-mono);">No. ${opt.id} · ${escHtml(opt.era)} · ${escHtml(opt.genre)}</div>
        </div>
      `;
      btn.addEventListener("click", () => handleListeningAnswer(idx));
      container.appendChild(btn);
    });
  }

  function handleListeningAnswer(selectedIdx) {
    if (listeningAnswered || !currentListeningQ) return;
    listeningAnswered = true;

    const isCorrect = selectedIdx === currentListeningQ.correctIndex;
    state.listeningTotal++;
    if (isCorrect) state.listeningCorrect++;
    saveState();

    isBlindMode = false;
    updateBlindCurtain();
    updateDeckLabels(currentDropMode, currentStartSec);
    if (currentTrack && currentTrack.id > 0) {
      syncInspectorToTrack(currentTrack.id, false);
    }
    syncPlayPauseButtons();

    const buttons = document.querySelectorAll("#listening-quiz-options .option-btn");
    buttons.forEach((btn, idx) => {
      btn.disabled = true;
      if (idx === currentListeningQ.correctIndex) btn.classList.add("correct");
      else if (idx === selectedIdx && !isCorrect) btn.classList.add("wrong");
    });

    const t = currentListeningQ.target;
    const curStatus = state.trackStatus[t.id] || "unseen";
    const feedback = document.getElementById("listening-quiz-feedback");
    feedback.innerHTML = `
      <div class="feedback-title" style="color:${isCorrect ? "var(--green)" : "var(--red)"}">
        ${isCorrect
          ? `${ico("check-circle", 17)} Correct Identification`
          : `${ico("x-circle", 17)} Incorrect — Work Playing: No. ${t.id}. ${escHtml(t.composer)} — ${escHtml(t.title)}`}
      </div>
      <div class="info-block" style="margin-bottom:8px;">
        <span class="info-label">${ico("headphones", 13)} Sonic Signature:</span> ${formatRichText(t.hook)}
      </div>
      <div class="info-block" style="margin-bottom:8px;">
        <span class="info-label">${ico("book-open", 13)} Historical Context:</span> ${formatRichText(t.history || t.mnemonic)}
      </div>
      ${t.musicalAnalysis ? `<div class="info-block" style="margin-bottom:8px;"><span class="info-label">${ico("layers", 13)} Form &amp; Texture:</span> ${formatRichText(t.musicalAnalysis)}</div>` : ""}
      <div class="trap-alert" style="margin-bottom:12px;">
        <span class="trap-label">${ico("alert-triangle", 13)} Examination Distinction:</span> ${formatRichText(t.trapTip)}
      </div>
      <div class="btn-row">
        <span style="font-size:11.5px;color:var(--text-muted);margin-right:4px;font-family:var(--font-mono);">Status (No. ${t.id}):</span>
        <button class="btn btn-sm btn-pill ${curStatus === "mastered" ? "btn-green" : ""}" onclick="window.setTrackMastery(${t.id}, 'mastered')">${ico("check", 12)} Mastered</button>
        <button class="btn btn-sm btn-pill ${curStatus === "confused" ? "btn-red" : ""}" onclick="window.setTrackMastery(${t.id}, 'confused')">${ico("alert-circle", 12)} Confused</button>
        <button class="btn btn-sm btn-pill ${curStatus === "review" ? "btn-gold" : ""}" onclick="window.setTrackMastery(${t.id}, 'review')">${ico("bookmark", 12)} Review</button>
      </div>
    `;
    feedback.classList.add("visible");
  }

  window.setTrackMastery = function (trackId, status) {
    if (state.trackStatus[trackId] === status) {
      delete state.trackStatus[trackId];
    } else {
      state.trackStatus[trackId] = status;
    }
    saveState();
    renderTrackLibrary();
    if (listeningAnswered && currentListeningQ && currentListeningQ.target.id === trackId) {
      const t = currentListeningQ.target;
      const curStatus = state.trackStatus[t.id] || "unseen";
      const feedback = document.getElementById("listening-quiz-feedback");
      if (feedback) {
        const btns = feedback.querySelectorAll(".btn-row button");
        if (btns.length === 3) {
          btns[0].className = `btn btn-sm btn-pill ${curStatus === "mastered" ? "btn-green" : ""}`;
          btns[1].className = `btn btn-sm btn-pill ${curStatus === "confused" ? "btn-red" : ""}`;
          btns[2].className = `btn btn-sm btn-pill ${curStatus === "review" ? "btn-gold" : ""}`;
        }
      }
    }
  };

  // =========================================================================
  // TAB 2: SOUND-ALIKE TRAPS (A/B COMPARATOR)
  // =========================================================================
  function renderTrapGroups() {
    const container = document.getElementById("traps-container");
    container.innerHTML = "";

    TRAPS.forEach((group) => {
      const card = document.createElement("div");
      card.className = "trap-group-card";

      const bulletsHtml = group.howToTell.map((b) => `<li>${formatRichText(b)}</li>`).join("");

      const groupTracks = group.trackIds.map((id) => TRACKS.find((t) => t.id === id)).filter(Boolean);
      const trackButtonsHtml = groupTracks
        .map(
          (t) => `
          <div style="background:var(--bg-subtle);border:1px solid var(--border);border-radius:12px;padding:13px;display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="track-num">No. ${t.id}</span>
              <span class="cue-badge" data-live-badge="${t.id}" style="${t.cueStart > 0 || t.id === 39 ? "" : "display:none;"}">${t.cueStart > 0 || t.id === 39 ? `${ico("clock", 11)} Cue: ${escHtml(t.cueNote)}` : ""}</span>
            </div>
            <div style="font-family:var(--font-serif);font-weight:700;font-size:14.5px;color:var(--text);">${escHtml(t.composer)} — ${escHtml(t.title)}</div>
            <div style="font-size:12px;color:var(--text-muted);">${escHtml(t.forces)}</div>
            <div class="btn-row" style="margin-top:auto;">
              <button class="btn btn-sm btn-pill btn-primary trap-play-toggle" data-id="${t.id}" onclick="window.toggleTrackPlay(${t.id}, 'cue', false)">${ico("play", 12)} Play Cue</button>
              <button class="btn btn-sm btn-pill" onclick="window.playTrackById(${t.id}, 'random', false)">${ico("shuffle", 12)} Drop</button>
            </div>
          </div>
        `
        )
        .join("");

      card.innerHTML = `
        <div class="trap-group-title">${escHtml(group.title)}</div>
        <div class="trap-group-sub">${escHtml(group.subtitle)}</div>
        <ul class="trap-list">${bulletsHtml}</ul>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">
          ${trackButtonsHtml}
        </div>
      `;
      container.appendChild(card);
    });
  }

  window.playTrackById = function (id, mode, blind) {
    const track = TRACKS.find((t) => t.id === id);
    if (track) playTrack(track, mode, blind);
  };

  // =========================================================================
  // TAB 3: 58-TRACK MASTER-DETAIL SPLIT VIEW & EDITORIAL WORK STUDY SHEET
  // =========================================================================
  function getTrapSiblings(track) {
    if (!track || !track.trapGroup) return [];
    const grp = TRAPS.find((g) => g.id === track.trapGroup);
    if (!grp) return [];
    return grp.trackIds
      .filter((id) => id !== track.id)
      .map((id) => TRACKS.find((t) => t.id === id))
      .filter(Boolean);
  }

  function syncInspectorToTrack(trackId, scrollIntoView = false) {
    if (!trackId || trackId <= 0) return;
    if (!TRACKS.some((x) => x.id === trackId)) return;
    selectedLibraryTrackId = trackId;
    document.querySelectorAll(".track-row").forEach((row) => {
      row.classList.toggle("selected", Number(row.dataset.id) === trackId);
    });
    renderTrackInspector();
    if (scrollIntoView) {
      const libSection = document.getElementById("view-library");
      if (libSection && libSection.classList.contains("active")) {
        const rowEl = document.querySelector(`.track-row[data-id="${trackId}"]`);
        if (rowEl) rowEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }

  function renderTrackInspector() {
    const panel = document.getElementById("library-inspector");
    if (!panel) return;
    if (!filteredLibraryTracks.length && !(selectedLibraryTrackId && TRACKS.some((x) => x.id === selectedLibraryTrackId))) {
      panel.innerHTML = `<div class="slide-empty-state" style="border:none;box-shadow:none;">No works match your current filter. Try clearing the search box.</div>`;
      return;
    }

    const t = TRACKS.find((x) => x.id === selectedLibraryTrackId) || filteredLibraryTracks[0];
    if (!t) {
      panel.innerHTML = `<div class="slide-empty-state" style="border:none;box-shadow:none;">No works match your current filter. Try clearing the search box.</div>`;
      return;
    }
    selectedLibraryTrackId = t.id;
    const idx = filteredLibraryTracks.findIndex((x) => x.id === t.id);
    const st = state.trackStatus[t.id] || "unseen";
    const isCurrent = currentTrack && currentTrack.id === t.id && hasLoadedVideoOnce;
    const hasSpecialCue = t.cueStart > 0 || t.id === 39;
    const siblings = getTrapSiblings(t);
    const showJumpToPlaying =
      currentTrack && currentTrack.id > 0 && !isBlindMode && selectedLibraryTrackId !== currentTrack.id;

    const siblingsHtml = siblings.length
      ? `<div class="trap-siblings-wrap">
           <div class="trap-siblings-label">Compare confusable siblings</div>
           <div class="trap-siblings-row">
             ${siblings
               .map(
                 (sib) => `<button class="btn btn-sm btn-pill" onclick="window.selectLibraryTrack(${sib.id}, true)">#${sib.id} ${escHtml(sib.composer.split(" ").pop())} — ${escHtml(sib.title.split("(")[0].trim())}</button>`
               )
               .join("")}
           </div>
         </div>`
      : "";

    panel.innerHTML = `
      <div class="inspector-top">
        <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;">
          <span class="track-num">No. ${t.id}</span>
          <span class="era-badge era-${t.era}">${escHtml(t.era)}</span>
          <span class="cue-badge" data-live-badge="${t.id}" style="${hasSpecialCue || isCurrent ? "display:inline-flex;" : "display:none;"}">
            ${hasSpecialCue ? `${ico("clock", 11)} Cue: ${escHtml(t.cueNote)}` : ""}
          </span>
          ${showJumpToPlaying ? `<button class="btn btn-sm btn-pill btn-gold" onclick="window.selectLibraryTrack(${currentTrack.id}, false)">${ico("headphones", 12)} Show Playing (#${currentTrack.id})</button>` : ""}
        </div>
        <div class="btn-row">
          <button class="btn btn-sm btn-pill ${st === "mastered" ? "btn-green" : ""}" onclick="window.setTrackMastery(${t.id}, 'mastered')">${ico("check", 12)} Mastered</button>
          <button class="btn btn-sm btn-pill ${st === "confused" ? "btn-red" : ""}" onclick="window.setTrackMastery(${t.id}, 'confused')">${ico("alert-circle", 12)} Confused</button>
          <button class="btn btn-sm btn-pill ${st === "review" ? "btn-gold" : ""}" onclick="window.setTrackMastery(${t.id}, 'review')">${ico("bookmark", 12)} Review</button>
          <button class="btn btn-icon" title="Previous Work (Up Arrow)" aria-label="Previous Work" onclick="window.stepLibraryTrack(-1)" ${idx <= 0 ? "disabled" : ""}>${ico("chevron-left", 15)}</button>
          <button class="btn btn-icon" title="Next Work (Down Arrow)" aria-label="Next Work" onclick="window.stepLibraryTrack(1)" ${idx === -1 || idx >= filteredLibraryTracks.length - 1 ? "disabled" : ""}>${ico("chevron-right", 15)}</button>
        </div>
      </div>

      <div class="inspector-hero">
        <div class="inspector-composer">${escHtml(t.composer)}</div>
        <h2 class="inspector-title">${escHtml(t.title)}</h2>
        <div class="inspector-meta">${escHtml(t.genre)} · ${escHtml(t.forces)}</div>
        <div class="btn-row">
          <button class="btn btn-sm btn-pill btn-primary ${isCurrent && isPlaying ? "btn-gold" : ""}" id="inspector-play-toggle" data-id="${t.id}" onclick="window.toggleTrackPlay(${t.id}, 'cue', false)">
            ${isCurrent && isPlaying ? `${ico("pause", 13)} Pause` : `${ico("play", 13)} Play (${formatTime(t.cueStart)})`}
          </button>
          ${t.themeStart !== t.cueStart ? `<button class="btn btn-sm btn-pill" onclick="window.playTrackById(${t.id}, 'theme', false)">${ico("bookmark", 12)} Main Theme (${formatTime(t.themeStart)})</button>` : ""}
          <button class="btn btn-sm btn-pill" onclick="window.playTrackById(${t.id}, 'random', false)">${ico("shuffle", 12)} Random Drop</button>
          <button class="btn btn-sm btn-pill" onclick="window.playTrackById(${t.id}, 'cue', false)">${ico("rotate-ccw", 12)} Restart Cue</button>
          <a class="btn btn-sm btn-pill" href="https://www.youtube.com/watch?v=${t.origYtId || t.ytId}&t=${t.cueStart}s" target="_blank" rel="noopener">YouTube ${ico("external-link", 11)}</a>
        </div>
      </div>

      <div class="inspector-callout-sonic">
        <div class="inspector-callout-label">${ico("headphones", 13)} Sonic Signature</div>
        <div class="inspector-callout-text">${formatRichText(t.hook)}</div>
      </div>

      <div class="inspector-callout-trap">
        <div class="inspector-callout-label">${ico("alert-triangle", 13)} Exam Distinction</div>
        <div class="inspector-callout-text">${formatRichText(t.trapTip)}</div>
        ${siblingsHtml}
      </div>

      ${t.musicalAnalysis ? `
      <div class="editorial-section">
        <div class="editorial-heading">${ico("layers", 15)} Musical Form &amp; Texture</div>
        <p class="editorial-prose">${formatRichText(t.musicalAnalysis)}</p>
      </div>` : ""}

      <div class="editorial-section">
        <div class="editorial-heading">${ico("book-open", 15)} Historical Background &amp; Lecture Context</div>
        <p class="editorial-prose">${formatRichText(t.history || t.mnemonic)}</p>
      </div>
    `;
    updateLiveTimers();
  }

  window.selectLibraryTrack = function (trackId, clearIfHidden = false) {
    const existsInFiltered = filteredLibraryTracks.some((x) => x.id === trackId);
    if (!existsInFiltered && clearIfHidden) {
      const searchInput = document.getElementById("lib-search");
      const eraSelect = document.getElementById("lib-era-filter");
      const statusSelect = document.getElementById("lib-status-filter");
      if (searchInput) searchInput.value = "";
      if (eraSelect) eraSelect.value = "all";
      if (statusSelect) statusSelect.value = "all";
      selectedLibraryTrackId = trackId;
      renderTrackLibrary();
    } else {
      selectedLibraryTrackId = trackId;
      document.querySelectorAll(".track-row").forEach((row) => {
        row.classList.toggle("selected", Number(row.dataset.id) === trackId);
      });
      renderTrackInspector();
    }
    const rowEl = document.querySelector(`.track-row[data-id="${trackId}"]`);
    if (rowEl) rowEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  window.stepLibraryTrack = function (delta) {
    if (!filteredLibraryTracks.length) return;
    const curIdx = filteredLibraryTracks.findIndex((x) => x.id === selectedLibraryTrackId);
    const nextIdx = Math.max(0, Math.min(filteredLibraryTracks.length - 1, (curIdx === -1 ? 0 : curIdx) + delta));
    const next = filteredLibraryTracks[nextIdx];
    if (next) window.selectLibraryTrack(next.id, false);
  };

  function renderTrackLibrary() {
    const list = document.getElementById("library-list");
    if (!list) return;

    const searchVal = (document.getElementById("lib-search").value || "").toLowerCase();
    const eraVal = document.getElementById("lib-era-filter").value;
    const statusVal = document.getElementById("lib-status-filter").value;

    filteredLibraryTracks = TRACKS.filter((t) => {
      if (eraVal !== "all" && t.era !== eraVal) return false;
      const st = state.trackStatus[t.id] || "unseen";
      if (statusVal === "mastered" && st !== "mastered") return false;
      if (statusVal === "flagged" && st !== "confused" && st !== "review") return false;
      if (statusVal === "unmastered" && st === "mastered") return false;
      if (searchVal) {
        const hay = `${t.id} ${t.composer} ${t.title} ${t.genre} ${t.forces} ${t.hook} ${t.history || ""} ${t.musicalAnalysis || ""}`.toLowerCase();
        if (!hay.includes(searchVal)) return false;
      }
      return true;
    });

    if (filteredLibraryTracks.length && !filteredLibraryTracks.some((x) => x.id === selectedLibraryTrackId)) {
      selectedLibraryTrackId = filteredLibraryTracks[0].id;
    }

    document.getElementById("lib-count-label").textContent = `Showing ${filteredLibraryTracks.length} of ${TRACKS.length} works`;

    if (!filteredLibraryTracks.length) {
      list.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:13px;">No matching works.</div>`;
      renderTrackInspector();
      return;
    }

    list.innerHTML = filteredLibraryTracks
      .map((t) => {
        const st = state.trackStatus[t.id] || "unseen";
        const isCurrent = currentTrack && currentTrack.id === t.id && hasLoadedVideoOnce;
        const isSelected = t.id === selectedLibraryTrackId;
        const hasSpecialCue = t.cueStart > 0 || t.id === 39;
        return `
        <div class="track-row ${isSelected ? "selected" : ""} ${isCurrent ? "playing" : ""}" data-id="${t.id}" onclick="window.selectLibraryTrack(${t.id}, false)">
          <button class="track-row-play" title="Play / Pause" aria-label="Play ${escHtml(t.title)}" onclick="event.stopPropagation(); window.toggleTrackPlay(${t.id}, 'cue', false); window.selectLibraryTrack(${t.id}, false);">
            ${isCurrent && isPlaying ? ico("pause", 12) : ico("play", 12)}
          </button>
          <div class="track-row-main">
            <div class="track-row-title">${t.id}. ${escHtml(t.title)}</div>
            <div class="track-row-sub">
              <span>${escHtml(t.composer)}</span>
              ${hasSpecialCue ? `<span class="track-row-cue">${escHtml(t.cueNote)}</span>` : ""}
            </div>
          </div>
          <div class="track-row-right">
            <span class="era-badge era-${t.era}" style="font-size:9.5px;padding:2px 6px;">${escHtml(t.era === "LateRomantic" ? "Late" : t.era)}</span>
            <span class="mastery-dot ${st}" title="${escHtml(st)}"></span>
          </div>
        </div>
      `;
      })
      .join("");

    renderTrackInspector();
  }

  window.playCustomClip = function (ytId, label, era) {
    const tempTrack = {
      id: -1,
      ytId: ytId,
      composer: "Lecture Video Clip",
      title: label || "Class Demonstration Video",
      era: era || "Course Lecture",
      forces: "PPT Slide Clip",
      genre: "PPT Slide Clip",
      cueStart: 0,
      themeStart: 0,
      dropRange: [10, 60]
    };
    playTrack(tempTrack, "cue", false);
  };

  window.scrollToSlideCard = function (domId) {
    const el = document.getElementById(domId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.style.boxShadow = "0 0 0 2px var(--accent)";
      setTimeout(() => {
        el.style.boxShadow = "";
      }, 1600);
    }
  };

  // =========================================================================
  // TAB 4: RECONSTRUCTED LECTURE NOTES + INTERACTIVE SLIDE SCRUBBER + LIGHTBOX
  // =========================================================================
  function openLightbox(src, alt) {
    const lb = document.getElementById("image-lightbox");
    const img = document.getElementById("lightbox-img");
    if (!lb || !img) return;
    img.src = src;
    img.alt = alt || "Slide visual enlarged";
    lb.classList.remove("hidden");
  }

  function closeLightbox() {
    const lb = document.getElementById("image-lightbox");
    if (lb) lb.classList.add("hidden");
  }

  function initLightbox() {
    const lb = document.getElementById("image-lightbox");
    const closeBtn = document.getElementById("btn-lightbox-close");
    const notesContainer = document.getElementById("slides-notes-container");
    if (notesContainer) {
      notesContainer.addEventListener("click", (e) => {
        if (e.target && e.target.tagName === "IMG" && e.target.classList.contains("slide-img-thumb")) {
          openLightbox(e.target.src, e.target.alt);
        }
      });
    }
    if (closeBtn) closeBtn.addEventListener("click", closeLightbox);
    if (lb) {
      lb.addEventListener("click", (e) => {
        if (e.target === lb) closeLightbox();
      });
    }
  }

  let filteredSlides = [];
  let activeSlideIdx = 0;
  let notesViewMode = "single"; // "single" | "all"

  function syncSlideScrubberUI() {
    const total = filteredSlides.length;
    const scrubber = document.getElementById("slide-scrubber");
    const quickSel = document.getElementById("slide-quick-select");
    const badgeEl = document.getElementById("slide-preview-badge");
    const eraEl = document.getElementById("slide-preview-era");
    const titleEl = document.getElementById("slide-preview-title");
    const posEl = document.getElementById("slide-preview-pos");
    const prevBtn = document.getElementById("btn-slide-prev");
    const nextBtn = document.getElementById("btn-slide-next");
    const modeBtn = document.getElementById("btn-notes-view-mode");
    const countLabel = document.getElementById("notes-count-label");

    if (modeBtn) {
      modeBtn.textContent = notesViewMode === "single" ? "Show All Slides" : "Single Slide Focus";
      modeBtn.classList.toggle("btn-primary", notesViewMode === "all");
    }

    if (total === 0) {
      if (scrubber) {
        scrubber.min = "0";
        scrubber.max = "0";
        scrubber.value = "0";
        scrubber.disabled = true;
        scrubber.style.setProperty("--slide-progress", "0%");
      }
      if (badgeEl) badgeEl.textContent = "0 Slides";
      if (eraEl) eraEl.style.display = "none";
      if (titleEl) titleEl.textContent = "No slides match your filter";
      if (posEl) posEl.textContent = "0 / 0";
      if (prevBtn) prevBtn.disabled = true;
      if (nextBtn) nextBtn.disabled = true;
      if (countLabel) countLabel.textContent = "0 matching slides";
      return;
    }

    activeSlideIdx = Math.max(0, Math.min(activeSlideIdx, total - 1));
    const cur = filteredSlides[activeSlideIdx];
    const shortSlide = String(cur.slideNum || cur.slides || "").replace(/\s*\(p\.\s*\d+[^)]*\)/i, "");

    if (badgeEl) badgeEl.textContent = `${cur.deckName} · ${shortSlide}`;
    if (eraEl) {
      eraEl.style.display = "inline-block";
      eraEl.textContent = cur.era;
    }
    if (titleEl) titleEl.textContent = cur.title;
    if (posEl) posEl.textContent = `${activeSlideIdx + 1} / ${total}`;

    if (scrubber) {
      scrubber.min = "0";
      scrubber.max = String(Math.max(0, total - 1));
      scrubber.value = String(activeSlideIdx);
      scrubber.disabled = total <= 1;
      const pct = total > 1 ? (activeSlideIdx / (total - 1)) * 100 : 100;
      scrubber.style.setProperty("--slide-progress", `${pct.toFixed(2)}%`);
    }

    if (quickSel && quickSel.value !== String(activeSlideIdx)) {
      quickSel.value = String(activeSlideIdx);
    }

    if (prevBtn) prevBtn.disabled = activeSlideIdx <= 0;
    if (nextBtn) nextBtn.disabled = activeSlideIdx >= total - 1;

    if (countLabel) {
      countLabel.textContent = notesViewMode === "single"
        ? `Slide ${activeSlideIdx + 1} of ${total}`
        : `Showing all ${total} slide lecture module${total === 1 ? "" : "s"}`;
    }
  }

  function buildSlideCardHtml(s, includeFooterNav) {
    const slideLabel = s.slideNum || s.slides || "";
    const paragraphsHtml = (s.narrative || s.lectureNotes || [])
      .map(
        (p) =>
          `<p style="font-size:14.5px;line-height:1.74;color:var(--text-body);margin-bottom:11px;">${formatRichText(p)}</p>`
      )
      .join("");

    const imagesHtml =
      s.images && s.images.length > 0
        ? `<div class="slide-img-strip">
            ${s.images
              .map(
                (imgSrc) =>
                  `<img src="${escHtml(imgSrc)}" alt="Slide visual (${escHtml(slideLabel)})" class="slide-img-thumb" />`
              )
              .join("")}
           </div>`
        : "";

    const conceptsHtml =
      s.concepts && s.concepts.length > 0
        ? `<div style="margin-top:14px;">
            <div class="section-kicker" style="font-family:var(--font-serif);font-size:14px;font-weight:700;color:var(--accent);margin-bottom:8px;border-bottom:1px solid var(--border);padding-bottom:4px;width:100%;">${ico("layers", 14)} Key Concepts, Terms &amp; Contrasts</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:10px;">
              ${s.concepts
                .map(
                  (c) => `
                  <div style="background:var(--bg-subtle);border:1px solid var(--border);border-left:3px solid var(--brass);padding:10px 12px;border-radius:var(--radius-sm);">
                    <div style="font-family:var(--font-serif);font-weight:700;font-size:13.5px;color:var(--text);margin-bottom:4px;">${formatRichText(c.term)}</div>
                    <div style="font-size:13px;line-height:1.58;color:var(--text-muted);">${formatRichText(c.detail)}</div>
                  </div>`
                )
                .join("")}
            </div>
           </div>`
        : "";

    const videosHtml =
      s.videos && s.videos.length > 0
        ? `<div style="margin-top:14px;">
            <div class="section-kicker" style="font-family:var(--font-serif);font-size:14px;font-weight:700;color:var(--accent);margin-bottom:8px;border-bottom:1px solid var(--border);padding-bottom:4px;width:100%;">${ico("list-music", 14)} Embedded Slide Video Clips &amp; Listening Examples (${s.videos.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${s.videos
                .map((v) => {
                  const isExamTrack = Boolean(v.trackId);
                  const playCall = isExamTrack
                    ? `window.toggleTrackPlay(${v.trackId}, 'cue', false)`
                    : `window.playCustomClip('${escHtml(v.ytId)}', '${escHtml(v.label).replace(/'/g, "\\'")}', '${escHtml(s.era).replace(/'/g, "\\'")}')`;
                  return `
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;background:${isExamTrack ? "var(--gold-soft)" : "var(--bg-subtle)"};border:1px solid ${isExamTrack ? "rgba(180,131,44,0.32)" : "var(--border)"};padding:10px 13px;border-radius:var(--radius-sm);">
                      <div style="flex:1;min-width:220px;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px;">
                          ${isExamTrack ? `<span class="track-num" style="background:var(--accent);color:#fff;border-color:var(--accent);">Exam Track No. ${v.trackId}</span>` : `<span class="track-num">Class Clip</span>`}
                          <strong style="font-family:var(--font-serif);font-size:13.5px;color:var(--text);">${escHtml(v.label)}</strong>
                        </div>
                        <div style="font-size:12.5px;color:var(--text-muted);line-height:1.5;">${formatRichText(v.why)}</div>
                      </div>
                      <div class="btn-row" style="flex-shrink:0;">
                        <button class="btn btn-sm btn-pill ${isExamTrack ? "btn-primary" : ""}" onclick="${playCall}">${ico("play", 11)} Play in Deck</button>
                        <a class="btn btn-sm btn-pill" href="https://www.youtube.com/watch?v=${escHtml(v.ytId)}" target="_blank" rel="noopener">YouTube ${ico("external-link", 11)}</a>
                      </div>
                    </div>`;
                })
                .join("")}
            </div>
           </div>`
        : "";

    const takeawaysHtml =
      s.examTakeaways && s.examTakeaways.length > 0
        ? `<div class="slide-trivia" style="margin-top:14px;">
            <div class="section-kicker" style="font-family:var(--font-serif);font-weight:700;font-size:13.5px;color:var(--brass);margin-bottom:4px;">${ico("sparkles", 14)} Finals Exam Takeaways &amp; Traps from ${escHtml(slideLabel)}:</div>
            <ul style="margin-left:18px;display:flex;flex-direction:column;gap:4px;">
              ${s.examTakeaways.map((t) => `<li style="font-size:13px;line-height:1.55;">${formatRichText(t)}</li>`).join("")}
            </ul>
           </div>`
        : "";

    const footerNavHtml = includeFooterNav
      ? `<div class="slide-footer-nav">
          <button class="btn btn-sm btn-pill" onclick="window.stepSlide(-1)" ${activeSlideIdx <= 0 ? "disabled" : ""}>${ico("chevron-left", 14)} Previous Slide</button>
          <span style="font-family:var(--font-mono);font-size:11.5px;color:var(--text-muted);">Slide ${activeSlideIdx + 1} of ${filteredSlides.length}</span>
          <button class="btn btn-sm btn-pill btn-primary" onclick="window.stepSlide(1)" ${activeSlideIdx >= filteredSlides.length - 1 ? "disabled" : ""}>Next Slide ${ico("chevron-right", 14)}</button>
         </div>`
      : "";

    return `
      <div class="slide-card" id="${s.domId}" style="transition:box-shadow 0.3s ease;">
        <div class="slide-header">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="track-num" style="font-size:12px;">${escHtml(s.deckName)} · ${escHtml(slideLabel)}</span>
            <span class="era-badge" style="background:var(--bg-elevated);color:var(--accent);border-color:var(--border);">${escHtml(s.era)}</span>
          </div>
        </div>
        <h3 style="font-family:var(--font-serif);font-size:19.5px;color:var(--text);margin:6px 0 10px 0;">${escHtml(s.title)}</h3>
        <div class="slide-raw"><strong>Exact Text on Prof. Chae's Slide:</strong> ${escHtml(s.rawCues)}</div>
        ${imagesHtml}
        <div style="margin-top:12px;">
          <div class="section-kicker" style="font-family:var(--font-serif);font-size:14px;font-weight:700;color:var(--accent);margin-bottom:8px;border-bottom:1px solid var(--border);padding-bottom:4px;width:100%;">${ico("book-open", 14)} Full Reconstructed Lecture Explanation</div>
          ${paragraphsHtml}
        </div>
        ${conceptsHtml}
        ${videosHtml}
        ${takeawaysHtml}
        ${footerNavHtml}
      </div>
    `;
  }

  function renderActiveSlideSet() {
    const container = document.getElementById("slides-notes-container");
    if (!container) return;
    syncSlideScrubberUI();
    if (!filteredSlides.length) {
      container.innerHTML = `<div class="slide-empty-state">No lecture slides match your current search or filter.</div>`;
      return;
    }
    if (notesViewMode === "single") {
      container.innerHTML = buildSlideCardHtml(filteredSlides[activeSlideIdx], true);
    } else {
      container.innerHTML = filteredSlides.map((s) => buildSlideCardHtml(s, false)).join("");
    }
  }

  window.stepSlide = function (delta) {
    if (!filteredSlides.length) return;
    const next = Math.max(0, Math.min(filteredSlides.length - 1, activeSlideIdx + delta));
    if (next === activeSlideIdx) return;
    activeSlideIdx = next;
    renderActiveSlideSet();
    if (notesViewMode === "all") {
      window.scrollToSlideCard(filteredSlides[activeSlideIdx].domId);
    }
  };

  function renderSlidesNotes(resetIndex = false) {
    const deckSelect = document.getElementById("notes-deck-filter").value;
    const eraSelectEl = document.getElementById("notes-era-filter");
    const eraSelect = eraSelectEl ? eraSelectEl.value : "all";
    const searchVal = (document.getElementById("notes-search").value || "").toLowerCase();
    const quickSel = document.getElementById("slide-quick-select");

    let items = [];
    if (deckSelect === "all" || deckSelect === "ppt3") {
      items = items.concat(
        (SLIDES.ppt3 || []).map((s, idx) =>
          Object.assign({ deckKey: "ppt3", deckName: "PPT III", domId: `slide-card-ppt3-${idx}` }, s)
        )
      );
    }
    if (deckSelect === "all" || deckSelect === "ppt4") {
      items = items.concat(
        (SLIDES.ppt4 || []).map((s, idx) =>
          Object.assign({ deckKey: "ppt4", deckName: "PPT IV", domId: `slide-card-ppt4-${idx}` }, s)
        )
      );
    }

    if (eraSelect !== "all") {
      items = items.filter((s) => {
        const e = (s.era || "").toLowerCase();
        if (eraSelect === "Overview") return e.includes("romantic overview") || e.includes("program vs");
        if (eraSelect === "EarlyRomantic") return e.includes("early romantic");
        if (eraSelect === "Opera") return e === "opera";
        if (eraSelect === "Nationalism") return e.includes("nationalism");
        if (eraSelect === "LateRomantic") return e.includes("late romantic");
        if (eraSelect === "Impressionism") return e.includes("impressionism");
        if (eraSelect === "Modern") return e.includes("modern");
        return true;
      });
    }

    if (searchVal) {
      items = items.filter((s) => {
        const nar = (s.narrative || s.lectureNotes || []).join(" ");
        const conc = (s.concepts || []).map((c) => `${c.term} ${c.detail}`).join(" ");
        const vids = (s.videos || []).map((v) => `${v.label} ${v.why}`).join(" ");
        const exam = (s.examTakeaways || []).join(" ");
        const hay = `${s.slideNum || s.slides} ${s.era} ${s.title} ${s.rawCues} ${nar} ${conc} ${vids} ${exam}`.toLowerCase();
        return hay.includes(searchVal);
      });
    }

    filteredSlides = items;
    if (resetIndex) activeSlideIdx = 0;
    if (activeSlideIdx >= filteredSlides.length) activeSlideIdx = Math.max(0, filteredSlides.length - 1);

    if (quickSel) {
      quickSel.innerHTML = filteredSlides
        .map((s, idx) => {
          const shortSlide = String(s.slideNum || s.slides || "").replace(/\s*\(p\.\s*\d+[^)]*\)/i, "");
          return `<option value="${idx}">${escHtml(s.deckName)} · ${escHtml(shortSlide)} — ${escHtml(s.title)}</option>`;
        })
        .join("");
    }

    renderActiveSlideSet();
  }

  function bindSlideNavigator() {
    const scrubber = document.getElementById("slide-scrubber");
    const quickSel = document.getElementById("slide-quick-select");
    const prevBtn = document.getElementById("btn-slide-prev");
    const nextBtn = document.getElementById("btn-slide-next");
    const modeBtn = document.getElementById("btn-notes-view-mode");

    if (scrubber) {
      scrubber.addEventListener("input", () => {
        const idx = Number(scrubber.value) || 0;
        if (idx !== activeSlideIdx) {
          activeSlideIdx = idx;
          if (notesViewMode === "single") {
            renderActiveSlideSet();
          } else {
            syncSlideScrubberUI();
          }
        }
      });
      scrubber.addEventListener("change", () => {
        if (notesViewMode === "all" && filteredSlides[activeSlideIdx]) {
          window.scrollToSlideCard(filteredSlides[activeSlideIdx].domId);
        }
      });
    }

    if (quickSel) {
      quickSel.addEventListener("change", () => {
        activeSlideIdx = Number(quickSel.value) || 0;
        renderActiveSlideSet();
        if (notesViewMode === "all" && filteredSlides[activeSlideIdx]) {
          window.scrollToSlideCard(filteredSlides[activeSlideIdx].domId);
        }
      });
    }

    if (prevBtn) prevBtn.addEventListener("click", () => window.stepSlide(-1));
    if (nextBtn) nextBtn.addEventListener("click", () => window.stepSlide(1));

    if (modeBtn) {
      modeBtn.addEventListener("click", () => {
        notesViewMode = notesViewMode === "single" ? "all" : "single";
        renderActiveSlideSet();
      });
    }
  }

  // =========================================================================
  // TAB 5: 40-QUESTION MOCK FINAL EXAM & THEORY DRILL
  // =========================================================================
  let examSession = null;

  function buildExamSession(mode) {
    function shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }

    if (mode === "theory25" || mode === "theoryAll" || mode === "theoryMissed") {
      let pool = THEORY_QS.slice();
      if (mode === "theoryMissed" && state.missedTheoryIds.length > 0) {
        pool = THEORY_QS.filter((q) => state.missedTheoryIds.includes(q.id));
      }
      const selected = mode === "theory25" ? shuffle(pool).slice(0, 25) : shuffle(pool);
      examSession = {
        mode,
        questions: selected.map((q) => ({ type: "theory", data: q })),
        currentIdx: 0,
        score: 0,
        answered: false
      };
    } else if (mode === "mock40") {
      const theory25 = shuffle(THEORY_QS)
        .slice(0, 25)
        .map((q) => ({ type: "theory", data: q }));
      const listen15Tracks = shuffle(TRACKS).slice(0, 15);
      const listen15 = listen15Tracks.map((target) => {
        const distractors = pickSmartDistractors(target, 3);
        const opts = shuffle([target, ...distractors]);
        return {
          type: "listening",
          data: {
            target,
            options: opts,
            answer: opts.findIndex((o) => o.id === target.id)
          }
        };
      });
      examSession = {
        mode: "mock40",
        questions: [...theory25, ...listen15],
        currentIdx: 0,
        score: 0,
        answered: false
      };
    }

    renderExamQuestion();
  }

  function renderExamQuestion() {
    const container = document.getElementById("exam-stage");
    if (!examSession || examSession.questions.length === 0) return;

    if (examSession.currentIdx >= examSession.questions.length) {
      const pct = Math.round((examSession.score / examSession.questions.length) * 100);
      container.innerHTML = `
        <div class="quiz-card" style="text-align:center;padding:36px;">
          <h2 style="font-family:var(--font-serif);font-size:24px;margin-bottom:8px;">Examination Complete</h2>
          <p style="font-family:var(--font-mono);font-size:18px;color:var(--accent);font-weight:700;margin-bottom:16px;">
            Final Score: ${examSession.score} / ${examSession.questions.length} (${pct}%)
          </p>
          <p style="color:var(--text-muted);max-width:520px;margin:0 auto 20px;">
            ${pct >= 90 ? "Excellent mastery across both written theory and listening identification." : "Review any missed items below or use Section II to drill confusable repertoire pairs."}
          </p>
          <div class="btn-row" style="justify-content:center;">
            <button class="btn btn-primary btn-pill" onclick="window.startExamMode('mock40')">I. New 40-Q Mock Final (25 + 15)</button>
            <button class="btn btn-pill" onclick="window.startExamMode('theory25')">II. New 25-Q Theory Examination</button>
            ${state.missedTheoryIds.length > 0 ? `<button class="btn btn-red btn-pill" onclick="window.startExamMode('theoryMissed')">Retry Missed Questions (${state.missedTheoryIds.length})</button>` : ""}
          </div>
        </div>
      `;
      return;
    }

    const item = examSession.questions[examSession.currentIdx];
    examSession.answered = false;
    const progressPct = Math.round(((examSession.currentIdx + 1) / examSession.questions.length) * 100);

    if (item.type === "theory") {
      const q = item.data;
      const optsHtml = q.options
        .map(
          (opt, idx) => `
          <button class="option-btn" onclick="window.submitExamAnswer(${idx})">
            <span class="option-num">${idx + 1}</span>
            <span>${escHtml(opt)}</span>
          </button>
        `
        )
        .join("");

      container.innerHTML = `
        <div class="quiz-card">
          <div class="exam-progress-track"><div class="exam-progress-fill" style="width:${progressPct}%;"></div></div>
          <div class="quiz-header">
            <span class="track-num">Question ${examSession.currentIdx + 1} of ${examSession.questions.length} · Written Theory (${escHtml(q.era)})</span>
            <span class="cue-badge">Score: ${examSession.score} / ${examSession.currentIdx}</span>
          </div>
          <div class="quiz-prompt">${escHtml(q.q)}</div>
          <div class="options-grid" id="exam-options-grid">${optsHtml}</div>
          <div class="feedback-box" id="exam-feedback-box"></div>
          <div class="btn-row" style="margin-top:14px;justify-content:flex-end;">
            <button class="btn btn-primary btn-pill" id="btn-exam-next" style="display:none;" onclick="window.nextExamQuestion()">Next Question ${ico("arrow-right", 13)}</button>
          </div>
        </div>
      `;
    } else {
      const lq = item.data;
      playTrack(lq.target, "cue", true);

      const optsHtml = lq.options
        .map(
          (opt, idx) => `
          <button class="option-btn" onclick="window.submitExamAnswer(${idx})">
            <span class="option-num">${idx + 1}</span>
            <div>
              <div style="font-family:var(--font-serif);font-size:15px;font-weight:700;">${escHtml(opt.composer)}</div>
              <div style="font-size:13.5px;color:var(--text-body);margin-top:2px;">${escHtml(opt.title)}</div>
              <div style="font-size:11px;color:var(--text-muted);font-family:var(--font-mono);margin-top:3px;">No. ${opt.id} · ${escHtml(opt.era)}</div>
            </div>
          </button>
        `
        )
        .join("");

      container.innerHTML = `
        <div class="quiz-card">
          <div class="exam-progress-track"><div class="exam-progress-fill" style="width:${progressPct}%;"></div></div>
          <div class="quiz-header">
            <span class="track-num section-kicker">${ico("headphones", 12)} Question ${examSession.currentIdx + 1} of ${examSession.questions.length} · Blind Listening</span>
            <span class="cue-badge">Score: ${examSession.score} / ${examSession.currentIdx}</span>
          </div>
          <div class="quiz-prompt">Listen to the excerpt currently playing. Identify the composer and work:</div>
          <div class="btn-row" style="margin-bottom:14px;">
            <button class="btn btn-sm btn-pill btn-primary" onclick="window.playTrackById(${lq.target.id}, 'cue', true)">${ico("rotate-ccw", 12)} Replay from Professor's Cue</button>
            <button class="btn btn-sm btn-pill" onclick="window.playTrackById(${lq.target.id}, 'random', true)">${ico("shuffle", 12)} Drop Needle Mid-Movement</button>
          </div>
          <div class="options-grid" id="exam-options-grid">${optsHtml}</div>
          <div class="feedback-box" id="exam-feedback-box"></div>
          <div class="btn-row" style="margin-top:14px;justify-content:flex-end;">
            <button class="btn btn-primary btn-pill" id="btn-exam-next" style="display:none;" onclick="window.nextExamQuestion()">Next Question ${ico("arrow-right", 13)}</button>
          </div>
        </div>
      `;
    }
  }

  window.submitExamAnswer = function (selectedIdx) {
    if (!examSession || examSession.answered) return;
    examSession.answered = true;

    const item = examSession.questions[examSession.currentIdx];
    const correctIdx = item.data.answer;
    const isCorrect = selectedIdx === correctIdx;

    if (isCorrect) examSession.score++;

    const buttons = document.querySelectorAll("#exam-options-grid .option-btn");
    buttons.forEach((btn, idx) => {
      btn.disabled = true;
      if (idx === correctIdx) btn.classList.add("correct");
      else if (idx === selectedIdx && !isCorrect) btn.classList.add("wrong");
    });

    const fb = document.getElementById("exam-feedback-box");
    if (item.type === "theory") {
      state.theoryTotal++;
      if (isCorrect) {
        state.theoryCorrect++;
        state.missedTheoryIds = state.missedTheoryIds.filter((id) => id !== item.data.id);
      } else {
        if (!state.missedTheoryIds.includes(item.data.id)) state.missedTheoryIds.push(item.data.id);
      }
      saveState();

      fb.innerHTML = `
        <div class="feedback-title" style="color:${isCorrect ? "var(--green)" : "var(--red)"}">
          ${isCorrect
            ? `${ico("check-circle", 17)} Correct`
            : `${ico("x-circle", 17)} Incorrect — Correct Answer: (${correctIdx + 1}) ${escHtml(item.data.options[correctIdx])}`}
        </div>
        <div style="font-size:13.5px;color:var(--text-body);">${formatRichText(item.data.exp)}</div>
      `;
    } else {
      state.listeningTotal++;
      if (isCorrect) state.listeningCorrect++;
      saveState();

      isBlindMode = false;
      updateBlindCurtain();
      updateDeckLabels(currentDropMode, currentStartSec);
      if (currentTrack && currentTrack.id > 0) {
        syncInspectorToTrack(currentTrack.id, false);
      }
      syncPlayPauseButtons();

      const t = item.data.target;
      fb.innerHTML = `
        <div class="feedback-title" style="color:${isCorrect ? "var(--green)" : "var(--red)"}">
          ${isCorrect
            ? `${ico("check-circle", 17)} Correct`
            : `${ico("x-circle", 17)} Incorrect — Work Playing: No. ${t.id}. ${escHtml(t.composer)} — ${escHtml(t.title)}`}
        </div>
        <div class="info-block" style="margin-bottom:6px;"><span class="info-label">${ico("headphones", 13)} Sonic Signature:</span> ${formatRichText(t.hook)}</div>
        <div class="info-block" style="margin-bottom:6px;"><span class="info-label">${ico("book-open", 13)} Historical Context:</span> ${formatRichText(t.history || t.mnemonic)}</div>
        <div class="trap-alert"><span class="trap-label">${ico("alert-triangle", 13)} Distinction:</span> ${formatRichText(t.trapTip)}</div>
      `;
    }

    fb.classList.add("visible");
    document.getElementById("btn-exam-next").style.display = "inline-flex";
  };

  window.nextExamQuestion = function () {
    if (!examSession) return;
    examSession.currentIdx++;
    renderExamQuestion();
  };

  window.startExamMode = function (mode) {
    buildExamSession(mode);
  };

  function activateTab(targetId) {
    const tabs = document.querySelectorAll(".nav-tab");
    const sections = document.querySelectorAll(".view-section");
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.target === targetId));
    sections.forEach((s) => s.classList.toggle("active", s.id === targetId));
  }

  function bindNavigation() {
    document.querySelectorAll(".nav-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        activateTab(tab.dataset.target);
      });
    });
  }

  function bindKeyboardShortcuts() {
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeLightbox();
        return;
      }
      if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;

      const activeSection = document.querySelector(".view-section.active");
      const activeId = activeSection ? activeSection.id : "";

      if (e.code === "Space" && !e.shiftKey) {
        e.preventDefault();
        toggleDeckPlayPause();
      } else if (e.key === "p" || e.key === "P" || e.key === "[") {
        advanceToNextTrack({ delta: -1, autoPlay: true, manual: true });
      } else if (e.key === "]" || (e.shiftKey && e.code === "Space")) {
        advanceToNextTrack({ delta: 1, autoPlay: true, manual: true });
      } else if (e.key === "l" || e.key === "L") {
        toggleLoopPlaylist();
      } else if (e.key === "r" || e.key === "R") {
        document.getElementById("btn-replay-cue").click();
      } else if (e.key === "j" || e.key === "J") {
        document.getElementById("btn-random-drop").click();
      } else if (e.key === "ArrowUp" && activeId === "view-library") {
        e.preventDefault();
        window.stepLibraryTrack(-1);
      } else if (e.key === "ArrowDown" && activeId === "view-library") {
        e.preventDefault();
        window.stepLibraryTrack(1);
      } else if (e.key === "ArrowLeft" && activeId === "view-notes") {
        e.preventDefault();
        window.stepSlide(-1);
      } else if (e.key === "ArrowRight" && activeId === "view-notes") {
        e.preventDefault();
        window.stepSlide(1);
      } else if (["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (activeId === "view-blind-quiz" && !listeningAnswered) {
          handleListeningAnswer(idx);
        } else if (activeId === "view-mock-exam" && examSession && !examSession.answered) {
          window.submitExamAnswer(idx);
        }
      } else if (e.key === "n" || e.key === "N" || e.key === "Enter") {
        if (activeId === "view-blind-quiz") {
          startNextListeningQuestion();
        } else if (activeId === "view-mock-exam" && examSession && examSession.answered) {
          window.nextExamQuestion();
        }
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.hydrateIcons) window.hydrateIcons(document);
    initTheme();
    loadState();
    updateHeaderStats();
    bindNavigation();
    bindDeckControls();
    bindKeyboardShortcuts();
    initLightbox();

    document.getElementById("btn-next-listen-q").addEventListener("click", startNextListeningQuestion);
    document.getElementById("quiz-pool-filter").addEventListener("change", (e) => {
      const val = e.target.value;
      if (CATEGORY_MAP[val]) {
        setDeckCategory(val, false);
      }
      startNextListeningQuestion();
    });
    document.getElementById("quiz-drop-mode").addEventListener("change", () => {
      if (currentListeningQ) {
        playTrack(currentListeningQ.target, document.getElementById("quiz-drop-mode").value, isBlindMode);
      }
    });

    renderTrapGroups();

    renderTrackLibrary();
    document.getElementById("lib-search").addEventListener("input", renderTrackLibrary);
    document.getElementById("lib-era-filter").addEventListener("change", renderTrackLibrary);
    document.getElementById("lib-status-filter").addEventListener("change", renderTrackLibrary);

    bindSlideNavigator();
    renderSlidesNotes(true);
    document.getElementById("notes-deck-filter").addEventListener("change", () => renderSlidesNotes(true));
    const eraFilterEl = document.getElementById("notes-era-filter");
    if (eraFilterEl) eraFilterEl.addEventListener("change", () => renderSlidesNotes(true));
    document.getElementById("notes-search").addEventListener("input", () => renderSlidesNotes(true));

    buildExamSession("theory25");

    const initialTarget = TRACKS[0];
    currentTrack = initialTarget;
    setDeckCategory("all", false);
    setupListeningQuestionForTrack(initialTarget, false);
    updateBlindCurtain();
    updateDeckLabels("cue", 0);
  });
})();
