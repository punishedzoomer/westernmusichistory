// Western Music History Finals Revision App Logic (Concert Hall Modern + Lucide SVG Icons)
(function () {
  const TRACKS = window.LISTENING_TRACKS || [];
  const TRAPS = window.TRAP_GROUPS || [];
  const SLIDES = window.FULL_SLIDE_DECKS || { ppt3: [], ppt4: [] };
  const THEORY_QS = window.THEORY_QUESTIONS || [];
  const CHAPTERS = window.STUDY_CHAPTERS || [];
  const FLASHCARDS = window.FLASHCARDS || [];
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
    missedTheoryIds: [],
    conqueredTheoryIds: [],
    flashcardStatus: {},
    autoFlagMisses: false
  };

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        state = Object.assign(state, parsed);
        if (!Array.isArray(state.missedTheoryIds)) state.missedTheoryIds = [];
        if (!Array.isArray(state.conqueredTheoryIds)) state.conqueredTheoryIds = [];
        if (!state.flashcardStatus || typeof state.flashcardStatus !== "object") state.flashcardStatus = {};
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
      strict: true,
      getTracks: () => TRACKS.filter((t) => state.trackStatus[t.id] === "confused" || state.trackStatus[t.id] === "review")
    },
    "confused": {
      label: "Confused",
      strict: true,
      getTracks: () => TRACKS.filter((t) => state.trackStatus[t.id] === "confused")
    },
    "review": {
      label: "Review",
      strict: true,
      getTracks: () => TRACKS.filter((t) => state.trackStatus[t.id] === "review")
    }
  };

  function getFlaggedTracks(scope = "all") {
    return TRACKS.filter((t) => {
      const st = state.trackStatus[t.id];
      if (scope === "confused") return st === "confused";
      if (scope === "review") return st === "review";
      return st === "confused" || st === "review";
    });
  }

  function updatePlaylistCounter() {
    const counterEl = document.getElementById("deck-playlist-counter");
    if (!counterEl || !currentTrack) return;
    if (isBlindMode) {
      counterEl.style.display = "none";
      return;
    }
    counterEl.style.display = "";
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
    if (!activePlaylistQueue.length && !catObj.strict) activePlaylistQueue = TRACKS.slice();

    const deckCatSelect = document.getElementById("deck-category-select");
    if (deckCatSelect && deckCatSelect.value !== categoryKey) {
      deckCatSelect.value = categoryKey;
    }

    const quizPoolSelect = document.getElementById("quiz-pool-filter");
    if (quizPoolSelect && Array.from(quizPoolSelect.options).some((o) => o.value === categoryKey)) {
      quizPoolSelect.value = categoryKey;
    }

    if (!activePlaylistQueue.length) {
      updatePlaylistCounter();
      syncPlayPauseButtons();
      return;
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
    updatePlaylistCounter();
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
    const totalFlagged = confused + review;
    document.getElementById("stat-flagged").textContent = `${totalFlagged} Flagged`;
    const flagBtn = document.getElementById("btn-flagged-focus");
    if (flagBtn) flagBtn.classList.toggle("has-flagged", totalFlagged > 0);
    const navFlagCount = document.getElementById("nav-flagged-count");
    if (navFlagCount) navFlagCount.textContent = String(totalFlagged);
    const navFlagTab = document.getElementById("nav-tab-flagged");
    if (navFlagTab) navFlagTab.classList.toggle("has-flagged", totalFlagged > 0);

    // Sync live flagged counts inside filter dropdowns & Tab V button
    const quizPool = document.getElementById("quiz-pool-filter");
    if (quizPool) {
      const fOpt = quizPool.querySelector('option[value="flagged"]');
      const cOpt = quizPool.querySelector('option[value="confused"]');
      const rOpt = quizPool.querySelector('option[value="review"]');
      if (fOpt) fOpt.textContent = `Flagged (Confused + Review) (${totalFlagged})`;
      if (cOpt) cOpt.textContent = `Confused Only (${confused})`;
      if (rOpt) rOpt.textContent = `Review Only (${review})`;
    }
    const examFlagBtn = document.getElementById("btn-exam-flagged-listen");
    if (examFlagBtn) {
      examFlagBtn.innerHTML = `${ico("flag", 13)} Flagged Listening Drill (${totalFlagged})`;
    }
    const autoFlagBtn = document.getElementById("btn-auto-flag-misses");
    if (autoFlagBtn) {
      autoFlagBtn.classList.toggle("btn-gold", Boolean(state.autoFlagMisses));
      autoFlagBtn.innerHTML = `${ico("flag", 12)} Auto-flag misses${state.autoFlagMisses ? ": ON" : ""}`;
    }

    const lPct = state.listeningTotal ? Math.round((state.listeningCorrect / state.listeningTotal) * 100) : 0;
    document.getElementById("stat-listen-score").textContent = `Listening: ${state.listeningCorrect}/${state.listeningTotal} (${lPct}%)`;
    const tPct = state.theoryTotal ? Math.round((state.theoryCorrect / state.theoryTotal) * 100) : 0;
    document.getElementById("stat-theory-score").textContent = `Theory: ${state.theoryCorrect}/${state.theoryTotal} (${tPct}%)`;
  }

  // =========================================================================
  // TAB 1: BLIND DROP-THE-NEEDLE LISTENING QUIZ (NO-REPEAT QUEUE)
  // =========================================================================
  let currentListeningQ = null;
  let listeningAnswered = false;
  let tab1QueueIds = [];
  let tab1QueueKey = "";

  function getFilteredQuizPool() {
    const filterVal = document.getElementById("quiz-pool-filter").value;
    if (CATEGORY_MAP[filterVal]) {
      const cat = CATEGORY_MAP[filterVal];
      const pool = cat.getTracks();
      if (cat.strict) return pool;
      if (filterVal === "unmastered" && pool.length < 4) return TRACKS;
      return pool.length ? pool : TRACKS;
    }
    return TRACKS;
  }

  function renderTab1EmptyFlaggedState(filterVal) {
    const container = document.getElementById("listening-quiz-options");
    const feedback = document.getElementById("listening-quiz-feedback");
    if (feedback) feedback.classList.remove("visible");
    if (!container) return;
    const label = filterVal === "confused" ? "Confused" : filterVal === "review" ? "Review" : "Flagged";
    container.innerHTML = `
      <div class="flagged-empty-state" style="grid-column:1/-1;padding:30px 20px;">
        <div class="flagged-empty-icon">${ico("flag", 28)}</div>
        <div class="flagged-empty-title">No ${label} songs yet</div>
        <div class="flagged-empty-sub">Switch scope back to All 58 Works or flag songs as Confused / Review while listening in Tab I or Tab III.</div>
        <div class="btn-row" style="justify-content:center;">
          <button type="button" class="btn btn-sm btn-pill btn-primary" onclick="document.getElementById('quiz-pool-filter').value='all'; document.getElementById('quiz-pool-filter').dispatchEvent(new Event('change'));">Switch to All 58 Works</button>
          <button type="button" class="btn btn-sm btn-pill" onclick="window.openFlaggedStudio()">Open Flagged Focus Studio</button>
        </div>
      </div>
    `;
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
    const filterVal = document.getElementById("quiz-pool-filter").value;
    const pool = getFilteredQuizPool();
    if (!pool.length) {
      currentListeningQ = null;
      renderTab1EmptyFlaggedState(filterVal);
      return;
    }
    const poolKey = `${filterVal}:${pool.map((t) => t.id).sort((a, b) => a - b).join(",")}`;
    if (tab1QueueKey !== poolKey || !tab1QueueIds.length) {
      tab1QueueKey = poolKey;
      tab1QueueIds = shuffleArr(pool.map((t) => t.id));
      if (currentListeningQ && tab1QueueIds.length > 1 && tab1QueueIds[0] === currentListeningQ.target.id) {
        tab1QueueIds.push(tab1QueueIds.shift());
      }
    }
    const nextId = tab1QueueIds.shift();
    const target = pool.find((t) => t.id === nextId) || pool[0];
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
    if (isCorrect) {
      state.listeningCorrect++;
    } else if (state.autoFlagMisses && !state.trackStatus[currentListeningQ.target.id]) {
      state.trackStatus[currentListeningQ.target.id] = "confused";
    } else if (state.autoFlagMisses && state.trackStatus[currentListeningQ.target.id] === "review") {
      state.trackStatus[currentListeningQ.target.id] = "confused";
    }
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
    if (activePlaylistCategory === "flagged" || activePlaylistCategory === "confused" || activePlaylistCategory === "review") {
      activePlaylistQueue = CATEGORY_MAP[activePlaylistCategory].getTracks();
      updatePlaylistCounter();
    }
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
    refreshFlaggedStudioUI(trackId);
    if (fcStatus === "flagged_tracks") buildFlashcardQueue(false);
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
      if (statusVal === "confused" && st !== "confused") return false;
      if (statusVal === "review" && st !== "review") return false;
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
  // TAB 4: ACTIVE-RECALL FLASHCARD STUDIO & QUICK FACTS
  // =========================================================================
  let studySubMode = "flashcards"; // "flashcards" | "quickfacts" | "visuals"
  let fcChapter = "all";
  let fcSlide = "all";
  let fcType = "all";
  let fcStatus = "due";
  let fcQueue = [];
  let fcIdx = 0;
  let fcFlipped = false;
  let fcHintShown = false;
  let fcInteractMode = "mcq"; // "mcq" | "flip"
  let fcMcqCache = {}; // cardId -> { options, correctIdx }
  let fcMcqAnswered = false;
  let fcMcqSelected = -1;
  let fcMcqPendingRequeue = false;
  let fcMcqPendingRemove = false;

  function resetCurrentCardViewState() {
    fcFlipped = false;
    fcHintShown = false;
    fcMcqAnswered = false;
    fcMcqSelected = -1;
    fcMcqPendingRequeue = false;
    fcMcqPendingRemove = false;
  }

  function prepareCurrentCardMcq(card) {
    if (!card) return { options: [], correctIdx: 0 };
    if (!fcMcqCache[card.id]) {
      const distractors = Array.isArray(card.distractors) ? card.distractors.slice(0, 3) : [];
      const opts = shuffleArr([card.back, ...distractors]);
      fcMcqCache[card.id] = {
        options: opts,
        correctIdx: opts.indexOf(card.back)
      };
    }
    return fcMcqCache[card.id];
  }

  function shuffleArr(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function chapterLabel(key) {
    const ch = CHAPTERS.find((c) => c.key === key);
    return ch ? ch.label : key;
  }

  function chapterShortName(key) {
    const ch = CHAPTERS.find((c) => c.key === key);
    return ch ? ch.shortName : key;
  }

  function setStudySubMode(mode) {
    studySubMode = mode;
    document.querySelectorAll(".study-mode-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.submode === mode);
    });
    const fcPane = document.getElementById("study-flashcards-pane");
    const qfPane = document.getElementById("study-quickfacts-pane");
    const visPane = document.getElementById("study-visuals-pane");
    if (fcPane) fcPane.classList.toggle("active", mode === "flashcards");
    if (qfPane) qfPane.classList.toggle("active", mode === "quickfacts");
    if (visPane) visPane.classList.toggle("active", mode === "visuals");
    if (mode === "quickfacts") renderQuickFacts();
  }

  function updateFlashcardOverallProgress() {
    const el = document.getElementById("fc-overall-progress");
    if (!el) return;
    const known = FLASHCARDS.filter((c) => state.flashcardStatus[c.id] === "known").length;
    el.textContent = `${known} / ${FLASHCARDS.length} Known`;
  }

  function renderFlashcardChapterGrid() {
    const grid = document.getElementById("fc-chapter-grid");
    if (!grid) return;
    updateFlashcardOverallProgress();

    const totalKnown = FLASHCARDS.filter((c) => state.flashcardStatus[c.id] === "known").length;
    const totalPct = FLASHCARDS.length ? Math.round((totalKnown / FLASHCARDS.length) * 100) : 0;

    const allCard = `
      <button type="button" class="chapter-card ${fcChapter === "all" ? "active" : ""}" onclick="window.selectFlashcardChapter('all')">
        <div class="chapter-card-top">
          <span class="chapter-card-name">All Chapters</span>
          <span class="chapter-card-stat">${totalKnown}/${FLASHCARDS.length}</span>
        </div>
        <div class="chapter-card-range">PPT 3 &amp; PPT 4 · 47 Slides</div>
        <div class="chapter-mini-bar"><div class="chapter-mini-fill" style="width:${totalPct}%;"></div></div>
      </button>
    `;

    const chapterCards = CHAPTERS.map((ch) => {
      const chCards = FLASHCARDS.filter((c) => c.chapter === ch.key);
      const known = chCards.filter((c) => state.flashcardStatus[c.id] === "known").length;
      const pct = chCards.length ? Math.round((known / chCards.length) * 100) : 0;
      return `
        <button type="button" class="chapter-card ${fcChapter === ch.key ? "active" : ""}" onclick="window.selectFlashcardChapter('${ch.key}')">
          <div class="chapter-card-top">
            <span class="chapter-card-name">${escHtml(ch.shortName)}</span>
            <span class="chapter-card-stat">${known}/${chCards.length}</span>
          </div>
          <div class="chapter-card-range">${escHtml(ch.range)}</div>
          <div class="chapter-mini-bar"><div class="chapter-mini-fill" style="width:${pct}%;"></div></div>
        </button>
      `;
    }).join("");

    grid.innerHTML = allCard + chapterCards;
  }

  function populateFlashcardSlideOptions() {
    const sel = document.getElementById("fc-slide-filter");
    if (!sel) return;
    const scoped = fcChapter === "all" ? FLASHCARDS : FLASHCARDS.filter((c) => c.chapter === fcChapter);
    const seen = new Set();
    const slideOpts = [];
    scoped.forEach((c) => {
      const key = `${c.deck}|${c.slideNum}`;
      if (!seen.has(key)) {
        seen.add(key);
        const deckLabel = c.deck === "ppt4" ? "PPT 4" : "PPT 3";
        slideOpts.push({ key, label: `${deckLabel} · ${c.slideNum}` });
      }
    });
    sel.innerHTML = `<option value="all">All Slides (${slideOpts.length})</option>` +
      slideOpts.map((o) => `<option value="${escHtml(o.key)}">${escHtml(o.label)}</option>`).join("");
    if (fcSlide !== "all" && !seen.has(fcSlide)) fcSlide = "all";
    sel.value = fcSlide;
  }

  function buildFlashcardQueue(doShuffle = false) {
    let items = FLASHCARDS.filter((c) => {
      if (fcChapter !== "all" && c.chapter !== fcChapter) return false;
      if (fcSlide !== "all" && `${c.deck}|${c.slideNum}` !== fcSlide) return false;
      if (fcType !== "all" && c.type !== fcType) return false;
      const st = state.flashcardStatus[c.id] || "unseen";
      if (fcStatus === "due" && st === "known") return false;
      if (fcStatus === "review" && st !== "again" && st !== "hard") return false;
      if (fcStatus === "known" && st !== "known") return false;
      if (fcStatus === "flagged_tracks") {
        const flaggedIds = new Set(getFlaggedTracks("all").map((t) => t.id));
        if (!c.trackId || !flaggedIds.has(c.trackId)) return false;
      }
      return true;
    });
    if (doShuffle) {
      items = shuffleArr(items);
      fcMcqCache = {};
    }
    fcQueue = items;
    fcIdx = 0;
    resetCurrentCardViewState();
    renderFlashcardChapterGrid();
    renderFlashcardStage();
  }

  window.setFlashcardInteractMode = function (mode) {
    fcInteractMode = mode === "flip" ? "flip" : "mcq";
    document.querySelectorAll(".fc-interact-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.fcmode === fcInteractMode);
    });
    resetCurrentCardViewState();
    renderFlashcardStage();
  };

  window.submitFlashcardMcq = function (selectedIdx) {
    if (fcMcqAnswered || !fcQueue.length) return;
    const card = fcQueue[fcIdx];
    const mcq = prepareCurrentCardMcq(card);
    fcMcqAnswered = true;
    fcMcqSelected = selectedIdx;
    const isCorrect = selectedIdx === mcq.correctIdx;

    if (isCorrect) {
      state.flashcardStatus[card.id] = "known";
      fcMcqPendingRemove = fcStatus === "due" || fcStatus === "review";
      fcMcqPendingRequeue = false;
    } else {
      state.flashcardStatus[card.id] = "again";
      fcMcqPendingRequeue = true;
      fcMcqPendingRemove = false;
    }
    saveState();
    renderFlashcardChapterGrid();
    renderFlashcardStage();
  };

  window.markCurrentMcqHard = function () {
    const card = fcQueue[fcIdx];
    if (!card) return;
    state.flashcardStatus[card.id] = "hard";
    fcMcqPendingRemove = false;
    fcMcqPendingRequeue = false;
    saveState();
    renderFlashcardChapterGrid();
    renderFlashcardStage();
  };

  window.advanceAfterMcq = function () {
    if (!fcQueue.length) return;
    const card = fcQueue[fcIdx];
    if (fcMcqPendingRequeue && card) {
      fcQueue.splice(fcIdx, 1);
      const insertAt = Math.min(fcQueue.length, fcIdx + 3);
      fcQueue.splice(insertAt, 0, card);
      delete fcMcqCache[card.id];
    } else if (fcMcqPendingRemove) {
      fcQueue.splice(fcIdx, 1);
    } else {
      fcIdx++;
    }
    if (fcIdx >= fcQueue.length) fcIdx = Math.max(0, fcQueue.length - 1);
    resetCurrentCardViewState();
    renderFlashcardChapterGrid();
    renderFlashcardStage();
  };

  window.selectFlashcardChapter = function (key) {
    fcChapter = key;
    fcSlide = "all";
    const chSel = document.getElementById("fc-chapter-filter");
    if (chSel) chSel.value = key;
    populateFlashcardSlideOptions();
    buildFlashcardQueue(false);
  };

  window.flipFlashcard = function () {
    if (!fcQueue.length) return;
    fcFlipped = !fcFlipped;
    renderFlashcardStage();
  };

  window.toggleFlashcardHint = function (ev) {
    if (ev) ev.stopPropagation();
    fcHintShown = !fcHintShown;
    renderFlashcardStage();
  };

  window.stepFlashcard = function (delta) {
    if (!fcQueue.length) return;
    if (fcInteractMode === "mcq" && fcMcqAnswered && delta > 0) {
      window.advanceAfterMcq();
      return;
    }
    fcIdx = Math.max(0, Math.min(fcQueue.length - 1, fcIdx + delta));
    resetCurrentCardViewState();
    renderFlashcardStage();
  };

  window.gradeFlashcard = function (grade) {
    const card = fcQueue[fcIdx];
    if (!card) return;
    state.flashcardStatus[card.id] = grade;
    saveState();

    if (grade === "again") {
      // Remove from current slot and re-insert 3 cards ahead so user retries it in this session
      fcQueue.splice(fcIdx, 1);
      const insertAt = Math.min(fcQueue.length, fcIdx + 3);
      fcQueue.splice(insertAt, 0, card);
    } else if (fcStatus === "due" && grade === "known") {
      fcQueue.splice(fcIdx, 1);
    } else if (fcStatus === "review" && grade === "known") {
      fcQueue.splice(fcIdx, 1);
    } else {
      fcIdx++;
    }

    if (fcIdx >= fcQueue.length) fcIdx = Math.max(0, fcQueue.length - 1);
    resetCurrentCardViewState();
    renderFlashcardChapterGrid();
    renderFlashcardStage();
  };

  function renderFlashcardStage() {
    const stage = document.getElementById("fc-stage");
    if (!stage) return;

    if (!fcQueue.length) {
      const msg = fcStatus === "due"
        ? "All cards in this filter are marked Known!"
        : fcStatus === "review"
          ? "No cards currently flagged as Again or Hard in this filter."
          : fcStatus === "flagged_tracks"
            ? "No flashcards are linked to currently flagged songs."
            : "No flashcards match the current filters.";
      stage.innerHTML = `
        <div class="quiz-card" style="text-align:center;padding:38px 24px;">
          <div style="color:var(--green);margin-bottom:10px;">${ico("check-circle", 34)}</div>
          <h3 style="font-family:var(--font-serif);font-size:20px;margin-bottom:8px;">${escHtml(msg)}</h3>
          <p style="font-size:13px;color:var(--text-muted);margin-bottom:18px;">Switch the queue to "All Cards" to review again or pick another chapter above.</p>
          <div class="btn-row" style="justify-content:center;">
            <button class="btn btn-primary btn-pill" onclick="document.getElementById('fc-status-filter').value='all'; document.getElementById('fc-status-filter').dispatchEvent(new Event('change'));">Show All Cards in Filter</button>
            <button class="btn btn-pill" onclick="window.selectFlashcardChapter('all')">All Chapters</button>
          </div>
        </div>
      `;
      return;
    }

    const card = fcQueue[fcIdx];
    const st = state.flashcardStatus[card.id] || "unseen";
    const deckLabel = card.deck === "ppt4" ? "PPT 4" : "PPT 3";
    const typeLabel = card.type === "composer" ? "Composer"
      : card.type === "term" ? "Term / -ism"
      : card.type === "work" ? "Work / Cue"
      : "Contrast / Trap";
    const statusBadge = st === "known"
      ? `<span class="fc-status-pill fc-status-known">Known</span>`
      : st === "hard"
        ? `<span class="fc-status-pill fc-status-hard">Hard</span>`
        : st === "again"
          ? `<span class="fc-status-pill fc-status-again">Again</span>`
          : "";
    const pct = fcQueue.length ? Math.round(((fcIdx + 1) / fcQueue.length) * 100) : 0;

    const audioBtnHtml = card.trackId
      ? `<button type="button" class="btn btn-sm btn-pill btn-primary" onclick="event.stopPropagation(); window.toggleTrackPlay(${card.trackId}, 'cue', false);">${ico("play", 12)} Play Track #${card.trackId}</button>`
      : "";

    if (fcInteractMode === "mcq" && Array.isArray(card.distractors) && card.distractors.length === 3) {
      const mcq = prepareCurrentCardMcq(card);
      const isCorrect = fcMcqAnswered && fcMcqSelected === mcq.correctIdx;

      const optionsHtml = mcq.options.map((opt, idx) => {
        let cls = "option-btn";
        if (fcMcqAnswered) {
          if (idx === mcq.correctIdx) cls += " correct";
          else if (idx === fcMcqSelected && !isCorrect) cls += " wrong";
        }
        return `
          <button type="button" class="${cls}" ${fcMcqAnswered ? "disabled" : ""} onclick="window.submitFlashcardMcq(${idx})">
            <span class="option-num">${idx + 1}</span>
            <span>${formatRichText(opt)}</span>
          </button>
        `;
      }).join("");

      const feedbackHtml = fcMcqAnswered
        ? `<div class="fc-mcq-why ${isCorrect ? "correct" : "wrong"}">
             <div style="font-family:var(--font-serif);font-weight:700;font-size:15px;color:${isCorrect ? "var(--green)" : "var(--red)"};margin-bottom:4px;display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
               ${isCorrect
                 ? `${ico("check-circle", 16)} Correct — Marked Known`
                 : `${ico("x-circle", 16)} Marked Again — will reappear in 3 cards`}
             </div>
             <div>${formatRichText(card.why || "")}</div>
           </div>`
        : "";

      const footerActions = fcMcqAnswered
        ? `<div class="flashcard-grade-bar">
             ${isCorrect ? `<button type="button" class="btn btn-gold btn-sm btn-pill" onclick="window.markCurrentMcqHard()">${ico("alert-circle", 12)} Lucky Guess? Mark Hard</button>` : ""}
             <button type="button" class="btn btn-primary btn-pill fc-grade-btn" onclick="window.advanceAfterMcq()">Next Card <span class="kbd">Enter</span> ${ico("arrow-right", 13)}</button>
           </div>`
        : `<div class="flashcard-grade-bar">
             <span class="fc-flip-hint">Choose option <span class="kbd">1</span>–<span class="kbd">4</span> · Auto-grades Known / Again</span>
           </div>`;

      stage.innerHTML = `
        <div class="exam-progress-track" style="margin-bottom:10px;"><div class="exam-progress-fill" style="width:${pct}%;"></div></div>
        <div class="flashcard-topbar">
          <span class="track-num">Card ${fcIdx + 1} of ${fcQueue.length} · ${escHtml(chapterShortName(card.chapter))}</span>
          <span class="fc-flip-hint">MCQ Mode · Keys: <span class="kbd">1</span>–<span class="kbd">4</span> answer · <span class="kbd">Enter</span> next</span>
        </div>

        <div class="flashcard-card fc-mcq-card">
          <div>
            <div class="flashcard-badges" style="margin-bottom:14px;">
              <span class="track-num">${escHtml(deckLabel)} · ${escHtml(card.slideNum)}</span>
              <span class="fc-type-badge fc-type-${escHtml(card.type)}">${escHtml(typeLabel)}</span>
              ${statusBadge}
            </div>
            <div class="flashcard-front-text" style="font-size:20px;margin-bottom:12px;">${formatRichText(card.front)}</div>
            ${audioBtnHtml ? `<div class="btn-row" style="margin-bottom:14px;">${audioBtnHtml}</div>` : ""}
            <div class="options-grid">${optionsHtml}</div>
            ${feedbackHtml}
          </div>
        </div>

        <div class="flashcard-footer-actions">
          <button type="button" class="btn btn-sm btn-pill" onclick="window.stepFlashcard(-1)" ${fcIdx <= 0 ? "disabled" : ""}>${ico("chevron-left", 14)} Prev</button>
          ${footerActions}
          <button type="button" class="btn btn-sm btn-pill" onclick="window.stepFlashcard(1)" ${!fcMcqAnswered && fcIdx >= fcQueue.length - 1 ? "disabled" : ""}>Next ${ico("chevron-right", 14)}</button>
        </div>
      `;
      return;
    }

    const hintBtnHtml = card.hint && !fcFlipped
      ? `<button type="button" class="btn btn-sm btn-pill" onclick="window.toggleFlashcardHint(event)">${ico("lightbulb", 13)} ${fcHintShown ? "Hide Hint" : "Hint (H)"}</button>`
      : "";

    const hintBoxHtml = card.hint && fcHintShown && !fcFlipped
      ? `<div class="flashcard-hint-box">${ico("lightbulb", 14)} <span>${formatRichText(card.hint)}</span></div>`
      : "";

    const whyLineHtml = card.why
      ? `<ul class="flashcard-bullets"><li>${formatRichText(card.why)}</li></ul>`
      : "";

    const answerHtml = fcFlipped
      ? `<div class="flashcard-answer" onclick="event.stopPropagation();">
           <div class="flashcard-answer-label">Answer</div>
           <div class="flashcard-answer-main">${formatRichText(card.back)}</div>
           ${whyLineHtml}
         </div>`
      : `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
           <span class="fc-flip-hint">Click card or press <span class="kbd">Space</span> to reveal answer</span>
         </div>`;

    const bottomActions = fcFlipped
      ? `<div class="flashcard-grade-bar">
           <button type="button" class="btn btn-red btn-pill fc-grade-btn" onclick="window.gradeFlashcard('again')">${ico("rotate-ccw", 13)} Again <span class="kbd">1</span></button>
           <button type="button" class="btn btn-gold btn-pill fc-grade-btn" onclick="window.gradeFlashcard('hard')">${ico("alert-circle", 13)} Hard <span class="kbd">2</span></button>
           <button type="button" class="btn btn-green btn-pill fc-grade-btn" onclick="window.gradeFlashcard('known')">${ico("check", 13)} Got It <span class="kbd">3</span></button>
         </div>`
      : `<div class="flashcard-grade-bar">
           <button type="button" class="btn btn-primary btn-pill fc-grade-btn" onclick="window.flipFlashcard()">${ico("eye", 14)} Show Answer <span class="kbd">Space</span></button>
         </div>`;

    stage.innerHTML = `
      <div class="exam-progress-track" style="margin-bottom:10px;"><div class="exam-progress-fill" style="width:${pct}%;"></div></div>
      <div class="flashcard-topbar">
        <span class="track-num">Card ${fcIdx + 1} of ${fcQueue.length} · ${escHtml(chapterShortName(card.chapter))}</span>
        <span class="fc-flip-hint">Keys: <span class="kbd">Space</span> flip · <span class="kbd">H</span> hint · <span class="kbd">1</span>–<span class="kbd">3</span> grade · <span class="kbd">←</span>/<span class="kbd">→</span> nav</span>
      </div>

      <div class="flashcard-card ${fcFlipped ? "is-flipped" : ""}" onclick="if (!${fcFlipped}) window.flipFlashcard();" role="button" tabindex="0">
        <div>
          <div class="flashcard-badges" style="margin-bottom:14px;">
            <span class="track-num">${escHtml(deckLabel)} · ${escHtml(card.slideNum)}</span>
            <span class="fc-type-badge fc-type-${escHtml(card.type)}">${escHtml(typeLabel)}</span>
            ${statusBadge}
          </div>
          <div class="flashcard-front-text">${formatRichText(card.front)}</div>
          <div class="btn-row" style="margin-top:12px;">
            ${audioBtnHtml}
            ${hintBtnHtml}
          </div>
        </div>
        ${hintBoxHtml}
        ${answerHtml}
      </div>

      <div class="flashcard-footer-actions">
        <button type="button" class="btn btn-sm btn-pill" onclick="window.stepFlashcard(-1)" ${fcIdx <= 0 ? "disabled" : ""}>${ico("chevron-left", 14)} Prev</button>
        ${bottomActions}
        <button type="button" class="btn btn-sm btn-pill" onclick="window.stepFlashcard(1)" ${fcIdx >= fcQueue.length - 1 ? "disabled" : ""}>Next ${ico("chevron-right", 14)}</button>
      </div>
    `;
  }

  function renderQuickFacts() {
    const container = document.getElementById("quickfacts-container");
    const countLabel = document.getElementById("qf-count-label");
    if (!container) return;

    const chVal = (document.getElementById("qf-chapter-filter") || {}).value || "all";
    const searchVal = ((document.getElementById("qf-search") || {}).value || "").toLowerCase();

    let rows = [];
    CHAPTERS.forEach((ch) => {
      if (chVal !== "all" && ch.key !== chVal) return;
      ch.slideMatches.forEach((sm) => {
        const deckArr = SLIDES[sm.deck] || [];
        const slideObj = deckArr.find((s) => s.slideNum === sm.slideNum);
        if (!slideObj) return;
        const deckLabel = sm.deck === "ppt4" ? "PPT 4" : "PPT 3";
        const facts = (slideObj.concepts || []).map((c) => `**${c.term}**: ${c.detail}`);
        const takes = (slideObj.examTakeaways || []);
        const hay = `${ch.label} ${slideObj.title} ${facts.join(" ")} ${takes.join(" ")} ${slideObj.rawCues || ""}`.toLowerCase();
        if (searchVal && !hay.includes(searchVal)) return;
        rows.push({ ch, deckLabel, slideObj, facts, takes });
      });
    });

    if (countLabel) countLabel.textContent = `${rows.length} fact sheet${rows.length === 1 ? "" : "s"}`;
    if (!rows.length) {
      container.innerHTML = `<div class="slide-empty-state" style="grid-column:1/-1;">No quick facts match your filter.</div>`;
      return;
    }

    container.innerHTML = rows.map(({ ch, deckLabel, slideObj, facts, takes }) => {
      const listItems = facts.map((f) => `<li>${formatRichText(f)}</li>`).join("");
      const takeHtml = takes.length
        ? `<div class="slide-trivia" style="margin-top:auto;padding:9px 11px;font-size:12px;"><strong>Exam Focus:</strong> ${formatRichText(takes[0])}</div>`
        : "";
      return `
        <div class="quickfact-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
            <span class="track-num">${escHtml(deckLabel)} · ${escHtml(slideObj.slideNum)}</span>
            <span class="era-badge era-${ch.era}" style="font-size:9.5px;padding:2px 7px;">${escHtml(ch.shortName)}</span>
          </div>
          <div class="quickfact-title">${escHtml(slideObj.title.replace(/^Course Cover — /, ""))}</div>
          ${listItems ? `<ul class="quickfact-list">${listItems}</ul>` : ""}
          ${takeHtml}
        </div>
      `;
    }).join("");
  }

  function initFlashcardStudio() {
    document.querySelectorAll(".study-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => setStudySubMode(btn.dataset.submode));
    });

    document.querySelectorAll(".fc-interact-btn").forEach((btn) => {
      btn.addEventListener("click", () => window.setFlashcardInteractMode(btn.dataset.fcmode));
    });

    const fcChSel = document.getElementById("fc-chapter-filter");
    const qfChSel = document.getElementById("qf-chapter-filter");
    const optsHtml = `<option value="all">All Chapters (8)</option>` +
      CHAPTERS.map((ch) => `<option value="${ch.key}">${escHtml(ch.label)}</option>`).join("");
    if (fcChSel) {
      fcChSel.innerHTML = optsHtml;
      fcChSel.addEventListener("change", () => {
        fcChapter = fcChSel.value;
        fcSlide = "all";
        populateFlashcardSlideOptions();
        buildFlashcardQueue(false);
      });
    }
    if (qfChSel) {
      qfChSel.innerHTML = optsHtml;
      qfChSel.addEventListener("change", renderQuickFacts);
    }
    const qfSearch = document.getElementById("qf-search");
    if (qfSearch) qfSearch.addEventListener("input", renderQuickFacts);

    const slideSel = document.getElementById("fc-slide-filter");
    if (slideSel) {
      slideSel.addEventListener("change", () => {
        fcSlide = slideSel.value;
        buildFlashcardQueue(false);
      });
    }
    const typeSel = document.getElementById("fc-type-filter");
    if (typeSel) {
      typeSel.addEventListener("change", () => {
        fcType = typeSel.value;
        buildFlashcardQueue(false);
      });
    }
    const statusSel = document.getElementById("fc-status-filter");
    if (statusSel) {
      statusSel.addEventListener("change", () => {
        fcStatus = statusSel.value;
        buildFlashcardQueue(false);
      });
    }

    const shufBtn = document.getElementById("btn-fc-shuffle");
    if (shufBtn) shufBtn.addEventListener("click", () => buildFlashcardQueue(true));

    const resetBtn = document.getElementById("btn-fc-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const scoped = fcChapter === "all" ? FLASHCARDS : FLASHCARDS.filter((c) => c.chapter === fcChapter);
        scoped.forEach((c) => { delete state.flashcardStatus[c.id]; });
        saveState();
        buildFlashcardQueue(false);
      });
    }

    populateFlashcardSlideOptions();
    buildFlashcardQueue(false);
  }

  // =========================================================================
  // TAB 5: 184-QUESTION COMPREHENSIVE MOCK FINAL EXAM & CHAPTER DRILLS
  // =========================================================================
  let examSession = null;

  function pickSmartTheoryQuestions(count, chapterFilter = null) {
    const pool = chapterFilter
      ? THEORY_QS.filter((q) => q.chapter === chapterFilter)
      : THEORY_QS.slice();
    const missedSet = new Set(state.missedTheoryIds);
    const conqueredSet = new Set(state.conqueredTheoryIds);

    // Prioritize: 1) missed, 2) unseen, 3) already conquered
    const missed = shuffleArr(pool.filter((q) => missedSet.has(q.id)));
    const unseen = shuffleArr(pool.filter((q) => !missedSet.has(q.id) && !conqueredSet.has(q.id)));
    const conquered = shuffleArr(pool.filter((q) => !missedSet.has(q.id) && conqueredSet.has(q.id)));

    if (!chapterFilter && count === 25 && CHAPTERS.length) {
      // Stratified sampling across all 8 chapters so mock exams cover the full syllabus
      const picked = [];
      const used = new Set();
      CHAPTERS.forEach((ch) => {
        const chPool = [...missed, ...unseen, ...conquered].filter((q) => q.chapter === ch.key && !used.has(q.id));
        const quota = Math.min(2, chPool.length);
        chPool.slice(0, quota).forEach((q) => { picked.push(q); used.add(q.id); });
      });
      const rest = [...missed, ...unseen, ...conquered].filter((q) => !used.has(q.id));
      picked.push(...rest.slice(0, Math.max(0, count - picked.length)));
      return shuffleArr(picked.slice(0, count));
    }

    return shuffleArr([...missed, ...unseen, ...conquered].slice(0, count));
  }

  function renderExamCoveragePanel() {
    const panel = document.getElementById("exam-coverage-panel");
    const missedBtn = document.getElementById("btn-exam-missed");
    const unseenBtn = document.getElementById("btn-exam-unseen");
    const conqueredSet = new Set(state.conqueredTheoryIds);
    const total = THEORY_QS.length;
    const conquered = THEORY_QS.filter((q) => conqueredSet.has(q.id)).length;
    const unseenCount = total - conquered;
    const pct = total ? Math.round((conquered / total) * 100) : 0;

    if (missedBtn) missedBtn.innerHTML = `${ico("alert-circle", 13)} Retry Missed (${state.missedTheoryIds.length})`;
    if (unseenBtn) unseenBtn.textContent = `All Unseen Qs (${unseenCount})`;

    if (!panel) return;
    const chipsHtml = CHAPTERS.map((ch) => {
      const chQs = THEORY_QS.filter((q) => q.chapter === ch.key);
      const chDone = chQs.filter((q) => conqueredSet.has(q.id)).length;
      const doneAll = chQs.length > 0 && chDone === chQs.length;
      return `
        <button type="button" class="exam-chip ${doneAll ? "complete" : ""}" onclick="window.startExamMode('chapter:${ch.key}')" title="Drill all ${chQs.length} questions in ${escHtml(ch.label)}">
          <span>${escHtml(ch.shortName)}</span>
          <span class="exam-chip-count">${chDone}/${chQs.length}</span>
        </button>
      `;
    }).join("");

    panel.innerHTML = `
      <div class="exam-coverage-top">
        <span class="exam-coverage-title">Syllabus Question Coverage (Click any chapter to drill)</span>
        <span class="exam-coverage-count">${conquered} / ${total} Conquered (${pct}%)</span>
      </div>
      <div class="exam-progress-track" style="margin-bottom:4px;"><div class="exam-progress-fill" style="width:${pct}%;background:var(--green);"></div></div>
      <div class="exam-chapter-chips">${chipsHtml}</div>
    `;
  }

  function buildExamSession(mode) {
    renderExamCoveragePanel();

    if (mode.startsWith("chapter:")) {
      const chKey = mode.slice("chapter:".length);
      const pool = shuffleArr(THEORY_QS.filter((q) => q.chapter === chKey));
      examSession = {
        mode,
        label: chapterLabel(chKey),
        questions: pool.map((q) => ({ type: "theory", data: q })),
        currentIdx: 0,
        score: 0,
        answered: false
      };
    } else if (mode === "theory25" || mode === "theoryUnseen" || mode === "theoryAll" || mode === "theoryMissed") {
      let selected = [];
      if (mode === "theory25") {
        selected = pickSmartTheoryQuestions(25);
      } else if (mode === "theoryUnseen") {
        const conqueredSet = new Set(state.conqueredTheoryIds);
        const unseen = THEORY_QS.filter((q) => !conqueredSet.has(q.id));
        selected = shuffleArr(unseen.length ? unseen : THEORY_QS);
      } else if (mode === "theoryMissed") {
        const missed = THEORY_QS.filter((q) => state.missedTheoryIds.includes(q.id));
        selected = shuffleArr(missed.length ? missed : THEORY_QS.slice(0, 25));
      } else {
        selected = shuffleArr(THEORY_QS);
      }
      examSession = {
        mode,
        questions: selected.map((q) => ({ type: "theory", data: q })),
        currentIdx: 0,
        score: 0,
        answered: false
      };
    } else if (mode === "listeningFlagged") {
      const flagged = getFlaggedTracks("all");
      if (!flagged.length) {
        examSession = { mode: "listeningFlagged", questions: [], currentIdx: 0, score: 0, answered: false };
        const container = document.getElementById("exam-stage");
        if (container) {
          container.innerHTML = `
            <div class="flagged-empty-state">
              <div class="flagged-empty-icon">${ico("flag", 30)}</div>
              <div class="flagged-empty-title">No flagged songs to drill yet</div>
              <div class="flagged-empty-sub">Mark tracks as Confused or Review in Tab I or Tab III first, then return here for a focused blind listening drill.</div>
              <div class="btn-row" style="justify-content:center;">
                <button type="button" class="btn btn-primary btn-pill" onclick="window.openFlaggedStudio()">Open Flagged Focus Studio</button>
              </div>
            </div>
          `;
        }
        return;
      }
      const listenTracks = shuffleArr(flagged);
      const listenQs = listenTracks.map((target) => {
        const distractors = pickSmartDistractors(target, 3);
        const opts = shuffleArr([target, ...distractors]);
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
        mode: "listeningFlagged",
        questions: listenQs,
        currentIdx: 0,
        score: 0,
        answered: false
      };
    } else if (mode === "mock40") {
      const theory25 = pickSmartTheoryQuestions(25).map((q) => ({ type: "theory", data: q }));
      const listen15Tracks = shuffleArr(TRACKS).slice(0, 15);
      const listen15 = listen15Tracks.map((target) => {
        const distractors = pickSmartDistractors(target, 3);
        const opts = shuffleArr([target, ...distractors]);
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
      renderExamCoveragePanel();
      container.innerHTML = `
        <div class="quiz-card" style="text-align:center;padding:36px;">
          <h2 style="font-family:var(--font-serif);font-size:24px;margin-bottom:8px;">Drill Complete</h2>
          <p style="font-family:var(--font-mono);font-size:18px;color:var(--accent);font-weight:700;margin-bottom:16px;">
            Final Score: ${examSession.score} / ${examSession.questions.length} (${pct}%)
          </p>
          <p style="color:var(--text-muted);max-width:520px;margin:0 auto 20px;">
            ${pct >= 90 ? "Excellent mastery! Move on to the next chapter or run a fresh unseen-first 40-Q Mock Final." : "Check your Syllabus Coverage chips above to hit weak chapters or retry missed questions."}
          </p>
          <div class="btn-row" style="justify-content:center;">
            <button class="btn btn-primary btn-pill" onclick="window.startExamMode('mock40')">New 40-Q Mock Final (25 + 15)</button>
            <button class="btn btn-pill" onclick="window.startExamMode('theory25')">New 25-Q Unseen Sprint</button>
            ${state.missedTheoryIds.length > 0 ? `<button class="btn btn-red btn-pill" onclick="window.startExamMode('theoryMissed')">Retry Missed (${state.missedTheoryIds.length})</button>` : ""}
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
      const chBadge = q.chapter ? chapterShortName(q.chapter) : q.era;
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
            <span class="track-num">Q${examSession.currentIdx + 1} / ${examSession.questions.length} · ${escHtml(chBadge)}</span>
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
            <span class="track-num section-kicker">${ico("headphones", 12)} Q${examSession.currentIdx + 1} / ${examSession.questions.length} · Blind Listening</span>
            <span class="cue-badge">Score: ${examSession.score} / ${examSession.currentIdx}</span>
          </div>
          <div class="quiz-prompt">Listen to the excerpt currently playing. Identify the composer and work:</div>
          <div class="btn-row" style="margin-bottom:14px;">
            <button class="btn btn-sm btn-pill btn-primary" onclick="window.playTrackById(${lq.target.id}, 'cue', true)">${ico("rotate-ccw", 12)} Replay from Cue</button>
            <button class="btn btn-sm btn-pill" onclick="window.playTrackById(${lq.target.id}, 'random', true)">${ico("shuffle", 12)} Random Mid-Track Drop</button>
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
        if (!state.conqueredTheoryIds.includes(item.data.id)) state.conqueredTheoryIds.push(item.data.id);
      } else {
        if (!state.missedTheoryIds.includes(item.data.id)) state.missedTheoryIds.push(item.data.id);
      }
      saveState();
      renderExamCoveragePanel();

      const srcBadge = item.data.slideRef
        ? `<span class="track-num" style="margin-left:8px;font-size:10.5px;">${escHtml(item.data.slideRef)}</span>`
        : "";

      fb.innerHTML = `
        <div class="feedback-title" style="color:${isCorrect ? "var(--green)" : "var(--red)"};display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
          <span>${isCorrect
            ? `${ico("check-circle", 17)} Correct`
            : `${ico("x-circle", 17)} Incorrect — Correct Answer: (${correctIdx + 1}) ${escHtml(item.data.options[correctIdx])}`}</span>
          ${srcBadge}
        </div>
        <div style="font-size:13.5px;color:var(--text-body);">${formatRichText(item.data.exp)}</div>
      `;
    } else {
      state.listeningTotal++;
      if (isCorrect) {
        state.listeningCorrect++;
      } else if (state.autoFlagMisses && item.data.target) {
        state.trackStatus[item.data.target.id] = "confused";
      }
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

  // =========================================================================
  // VIEW 6: DEDICATED FLAGGED SONGS FOCUS STUDIO (CONFUSED / REVIEW)
  // =========================================================================
  let flaggedScope = "all"; // "all" | "confused" | "review"
  let flaggedMode = "drill"; // "drill" | "compare"
  let flaggedQueueIds = [];
  let flaggedCurrentQ = null;
  let flaggedAnswered = false;
  let flaggedDrillDoneCount = 0;
  let flaggedDrillTotalCount = 0;

  function updateFlaggedScopeCounts() {
    const allN = getFlaggedTracks("all").length;
    const confN = getFlaggedTracks("confused").length;
    const revN = getFlaggedTracks("review").length;
    const allBtn = document.getElementById("flagged-scope-all");
    const confBtn = document.getElementById("flagged-scope-confused");
    const revBtn = document.getElementById("flagged-scope-review");
    if (allBtn) allBtn.textContent = `All Flagged (${allN})`;
    if (confBtn) confBtn.textContent = `Confused Only (${confN})`;
    if (revBtn) revBtn.textContent = `Review Only (${revN})`;
  }

  function pickFlaggedDistractors(target, scopePool) {
    const othersFlagged = scopePool.filter((t) => t.id !== target.id);
    const sameTrap = TRACKS.filter((t) => t.id !== target.id && target.trapGroup && t.trapGroup === target.trapGroup && !othersFlagged.some((o) => o.id === t.id));
    const rest = TRACKS.filter((t) => t.id !== target.id && !othersFlagged.some((o) => o.id === t.id) && !sameTrap.some((o) => o.id === t.id));
    return [...shuffleArr(othersFlagged), ...shuffleArr(sameTrap), ...shuffleArr(rest)].slice(0, 3);
  }

  function renderFlaggedEmptyState(targetEl, scopeLabel) {
    if (!targetEl) return;
    targetEl.innerHTML = `
      <div class="flagged-empty-state">
        <div class="flagged-empty-icon">${ico("flag", 34)}</div>
        <div class="flagged-empty-title">No songs currently marked ${escHtml(scopeLabel)}</div>
        <div class="flagged-empty-sub">Flag any song as <strong>Confused</strong> or <strong>Review</strong> in Tab I (Blind Quiz) or Tab III (Repertoire Index) — it will appear right here for laser-focused drilling without unflagged fillers.</div>
        <div class="btn-row" style="justify-content:center;">
          <button type="button" class="btn btn-primary btn-pill" onclick="window.jumpToTab('view-library')">${ico("music", 13)} Browse Repertoire (58)</button>
          <button type="button" class="btn btn-pill" onclick="window.jumpToTab('view-blind-quiz')">${ico("headphones", 13)} Blind Listening Quiz</button>
        </div>
      </div>
    `;
  }

  window.jumpToTab = function (tabId) {
    activateTab(tabId);
  };

  window.openFlaggedStudio = function (scope) {
    if (scope) flaggedScope = scope;
    document.querySelectorAll(".flagged-scope-btn").forEach((b) => b.classList.toggle("active", b.dataset.scope === flaggedScope));
    activateTab("view-flagged");
    renderFlaggedStudio(true);
  };

  function rebuildFlaggedQueue() {
    const pool = getFlaggedTracks(flaggedScope);
    flaggedQueueIds = shuffleArr(pool.map((t) => t.id));
    flaggedDrillDoneCount = 0;
    flaggedDrillTotalCount = pool.length;
  }

  window.startNextFlaggedQuestion = function (autoPlay = true) {
    const stage = document.getElementById("flagged-drill-stage");
    if (!stage) return;
    const pool = getFlaggedTracks(flaggedScope);
    const scopeLabel = flaggedScope === "confused" ? "Confused" : flaggedScope === "review" ? "Review" : "Flagged";

    if (!pool.length) {
      flaggedCurrentQ = null;
      renderFlaggedEmptyState(stage, scopeLabel);
      return;
    }

    // Remove any IDs that are no longer in the active flagged scope
    const validIds = new Set(pool.map((t) => t.id));
    flaggedQueueIds = flaggedQueueIds.filter((id) => validIds.has(id));
    if (!flaggedQueueIds.length) {
      flaggedQueueIds = shuffleArr(pool.map((t) => t.id));
      flaggedDrillDoneCount = 0;
      flaggedDrillTotalCount = pool.length;
      if (flaggedCurrentQ && flaggedQueueIds.length > 1 && flaggedQueueIds[0] === flaggedCurrentQ.target.id) {
        flaggedQueueIds.push(flaggedQueueIds.shift());
      }
    }

    const nextId = flaggedQueueIds.shift();
    const target = pool.find((t) => t.id === nextId) || pool[0];
    const distractors = pickFlaggedDistractors(target, pool);
    const options = shuffleArr([target, ...distractors]);

    flaggedCurrentQ = {
      target,
      options,
      correctIndex: options.findIndex((o) => o.id === target.id)
    };
    flaggedAnswered = false;

    if (autoPlay) {
      const dropSel = document.getElementById("flagged-drop-mode");
      playTrack(target, dropSel ? dropSel.value : "cue", true);
    }

    renderFlaggedDrillCard();
  };

  function renderFlaggedDrillCard() {
    const stage = document.getElementById("flagged-drill-stage");
    if (!stage) return;
    const pool = getFlaggedTracks(flaggedScope);
    const scopeLabel = flaggedScope === "confused" ? "Confused" : flaggedScope === "review" ? "Review" : "Flagged";
    if (!pool.length || !flaggedCurrentQ) {
      renderFlaggedEmptyState(stage, scopeLabel);
      return;
    }

    const remaining = flaggedQueueIds.length + 1;
    const total = Math.max(pool.length, flaggedDrillTotalCount || pool.length);
    const pct = total ? Math.round(((total - remaining + 1) / total) * 100) : 0;

    const optsHtml = flaggedCurrentQ.options.map((opt, idx) => `
      <button type="button" class="option-btn" onclick="window.handleFlaggedAnswer(${idx})">
        <span class="option-num">${idx + 1}</span>
        <div>
          <div style="font-family:var(--font-serif);font-size:15px;font-weight:700;line-height:1.3;">${escHtml(opt.composer)}</div>
          <div style="font-size:13.5px;color:var(--text-body);margin-top:2px;">${escHtml(opt.title)}</div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:4px;font-family:var(--font-mono);">No. ${opt.id} · ${escHtml(opt.era)} · ${escHtml(opt.genre)}</div>
        </div>
      </button>
    `).join("");

    stage.innerHTML = `
      <div class="quiz-card">
        <div class="exam-progress-track"><div class="exam-progress-fill" style="width:${pct}%;background:var(--brass);"></div></div>
        <div class="quiz-header">
          <span class="track-num section-kicker">${ico("flag", 12)} ${escHtml(scopeLabel)} Blind Drill · Remaining: ${remaining} of ${pool.length}</span>
          <span class="cue-badge">Strict Queue · Zero Unflagged Fillers</span>
        </div>
        <div class="btn-row" style="margin-bottom:14px;">
          <button type="button" class="btn btn-sm btn-pill btn-primary" onclick="window.replayFlaggedCurrent('cue')">${ico("play", 12)} Play Cue</button>
          <button type="button" class="btn btn-sm btn-pill" onclick="window.replayFlaggedCurrent('random')">${ico("shuffle", 12)} Random Drop</button>
          <button type="button" class="btn btn-sm btn-pill" onclick="window.startNextFlaggedQuestion(true)">${ico("skip-forward", 12)} Skip to Next Flagged</button>
        </div>
        <div class="quiz-prompt">Identify this flagged work from the excerpt playing:</div>
        <div class="options-grid" id="flagged-quiz-options">${optsHtml}</div>
        <div class="feedback-box" id="flagged-quiz-feedback"></div>
      </div>
    `;
  }

  window.replayFlaggedCurrent = function (mode) {
    if (flaggedCurrentQ && flaggedCurrentQ.target) {
      playTrack(flaggedCurrentQ.target, mode || "cue", !flaggedAnswered);
    }
  };

  window.handleFlaggedAnswer = function (selectedIdx) {
    if (flaggedAnswered || !flaggedCurrentQ) return;
    flaggedAnswered = true;
    flaggedDrillDoneCount++;

    const isCorrect = selectedIdx === flaggedCurrentQ.correctIndex;
    state.listeningTotal++;
    if (isCorrect) state.listeningCorrect++;
    saveState();

    isBlindMode = false;
    updateBlindCurtain();
    updateDeckLabels(currentDropMode, currentStartSec);
    if (currentTrack && currentTrack.id > 0) syncInspectorToTrack(currentTrack.id, false);
    syncPlayPauseButtons();

    const buttons = document.querySelectorAll("#flagged-quiz-options .option-btn");
    buttons.forEach((btn, idx) => {
      btn.disabled = true;
      if (idx === flaggedCurrentQ.correctIndex) btn.classList.add("correct");
      else if (idx === selectedIdx && !isCorrect) btn.classList.add("wrong");
    });

    const t = flaggedCurrentQ.target;
    const curStatus = state.trackStatus[t.id] || "unseen";
    const fb = document.getElementById("flagged-quiz-feedback");
    if (!fb) return;

    fb.innerHTML = `
      <div class="feedback-title" style="color:${isCorrect ? "var(--green)" : "var(--red)"};display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span>${isCorrect
          ? `${ico("check-circle", 17)} Correct — No. ${t.id}. ${escHtml(t.composer)} — ${escHtml(t.title)}`
          : `${ico("x-circle", 17)} Incorrect — No. ${t.id}. ${escHtml(t.composer)} — ${escHtml(t.title)}`}</span>
        ${curStatus === "confused" || curStatus === "review" ? `<span class="flagged-badge-pill flagged-badge-${curStatus}">${escHtml(curStatus)}</span>` : ""}
      </div>
      <div class="info-block" style="margin-bottom:8px;"><span class="info-label">${ico("headphones", 13)} Sonic Signature:</span> ${formatRichText(t.hook)}</div>
      <div class="trap-alert" style="margin-bottom:12px;"><span class="trap-label">${ico("alert-triangle", 13)} Exam Distinction:</span> ${formatRichText(t.trapTip)}</div>
      <div class="btn-row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div class="btn-row">
          <button type="button" class="btn btn-sm btn-pill btn-green" onclick="window.promoteFlaggedToMastered(${t.id})">${ico("check", 12)} Promote to Mastered (Remove from Queue)</button>
          <button type="button" class="btn btn-sm btn-pill ${curStatus === "confused" ? "btn-red" : ""}" onclick="window.setTrackMastery(${t.id}, 'confused')">Keep Confused</button>
          <button type="button" class="btn btn-sm btn-pill ${curStatus === "review" ? "btn-gold" : ""}" onclick="window.setTrackMastery(${t.id}, 'review')">Keep Review</button>
        </div>
        <button type="button" class="btn btn-sm btn-pill btn-primary" onclick="window.startNextFlaggedQuestion(true)">Next Flagged Track ${ico("arrow-right", 13)}</button>
      </div>
    `;
    fb.classList.add("visible");
  };

  window.promoteFlaggedToMastered = function (trackId) {
    state.trackStatus[trackId] = "mastered";
    saveState();
    renderTrackLibrary();
    flaggedQueueIds = flaggedQueueIds.filter((id) => id !== trackId);
    updateFlaggedScopeCounts();
    if (flaggedMode === "compare") {
      renderFlaggedCompareSheet();
    } else {
      window.startNextFlaggedQuestion(true);
    }
    if (fcStatus === "flagged_tracks") buildFlashcardQueue(false);
  };

  function renderFlaggedCompareSheet() {
    const stage = document.getElementById("flagged-compare-stage");
    if (!stage) return;
    const pool = getFlaggedTracks(flaggedScope);
    const scopeLabel = flaggedScope === "confused" ? "Confused" : flaggedScope === "review" ? "Review" : "Flagged";

    if (!pool.length) {
      renderFlaggedEmptyState(stage, scopeLabel);
      return;
    }

    const cardsHtml = pool.map((t) => {
      const st = state.trackStatus[t.id];
      const hasCue = t.cueStart > 0 || t.id === 39;
      return `
        <div class="flagged-compare-card is-${escHtml(st)}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <span class="track-num">No. ${t.id}</span>
              <span class="era-badge era-${escHtml(t.era)}">${escHtml(t.era)}</span>
              <span class="flagged-badge-pill flagged-badge-${escHtml(st)}">${escHtml(st)}</span>
            </div>
            ${hasCue ? `<span class="cue-badge">${ico("clock", 11)} ${escHtml(t.cueNote)}</span>` : ""}
          </div>
          <div>
            <div style="font-size:11.5px;font-weight:700;color:var(--brass);text-transform:uppercase;letter-spacing:0.03em;">${escHtml(t.composer)}</div>
            <div style="font-family:var(--font-serif);font-size:16.5px;font-weight:700;color:var(--text);line-height:1.3;">${escHtml(t.title)}</div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-sm btn-pill btn-primary" onclick="window.toggleTrackPlay(${t.id}, 'cue', false)">${ico("play", 12)} Play Cue</button>
            <button type="button" class="btn btn-sm btn-pill" onclick="window.playTrackById(${t.id}, 'random', false)">${ico("shuffle", 12)} Random Drop</button>
            <button type="button" class="btn btn-sm btn-pill" onclick="window.jumpToTab('view-library'); window.selectLibraryTrack(${t.id}, true);">${ico("book-open", 12)} Study Sheet</button>
          </div>
          <div class="info-block" style="font-size:12.5px;"><strong>Sonic Signature:</strong> ${formatRichText(t.hook)}</div>
          <div class="trap-alert" style="font-size:12px;"><strong>Exam Distinction:</strong> ${formatRichText(t.trapTip)}</div>
          <div class="btn-row" style="margin-top:auto;">
            <button type="button" class="btn btn-sm btn-pill btn-green" onclick="window.promoteFlaggedToMastered(${t.id})">${ico("check", 12)} Mastered</button>
            <button type="button" class="btn btn-sm btn-pill ${st === "confused" ? "btn-red" : ""}" onclick="window.setTrackMastery(${t.id}, 'confused')">Confused</button>
            <button type="button" class="btn btn-sm btn-pill ${st === "review" ? "btn-gold" : ""}" onclick="window.setTrackMastery(${t.id}, 'review')">Review</button>
          </div>
        </div>
      `;
    }).join("");

    stage.innerHTML = `<div class="flagged-compare-grid">${cardsHtml}</div>`;
  }

  function renderFlaggedStudio(rebuild = false) {
    updateFlaggedScopeCounts();
    const drillEl = document.getElementById("flagged-drill-stage");
    const cmpEl = document.getElementById("flagged-compare-stage");
    const dropWrap = document.getElementById("flagged-drop-wrap");
    if (drillEl) drillEl.style.display = flaggedMode === "drill" ? "block" : "none";
    if (cmpEl) cmpEl.style.display = flaggedMode === "compare" ? "block" : "none";
    if (dropWrap) dropWrap.style.display = flaggedMode === "drill" ? "flex" : "none";

    if (flaggedMode === "compare") {
      renderFlaggedCompareSheet();
    } else {
      if (rebuild) rebuildFlaggedQueue();
      window.startNextFlaggedQuestion(false);
    }
  }

  function refreshFlaggedStudioUI(changedTrackId) {
    updateFlaggedScopeCounts();
    const flaggedView = document.getElementById("view-flagged");
    if (!flaggedView) return;
    if (flaggedMode === "compare") {
      renderFlaggedCompareSheet();
    } else if (flaggedCurrentQ && flaggedCurrentQ.target.id === changedTrackId && flaggedAnswered) {
      const fb = document.getElementById("flagged-quiz-feedback");
      if (fb) {
        const curStatus = state.trackStatus[changedTrackId] || "unseen";
        const keepBtns = fb.querySelectorAll(".btn-row .btn-row button");
        if (keepBtns.length === 3) {
          keepBtns[1].className = `btn btn-sm btn-pill ${curStatus === "confused" ? "btn-red" : ""}`;
          keepBtns[2].className = `btn btn-sm btn-pill ${curStatus === "review" ? "btn-gold" : ""}`;
        }
      }
    } else if (flaggedView.classList.contains("active") && !flaggedCurrentQ) {
      renderFlaggedStudio(true);
    }
  }

  function initFlaggedStudio() {
    const headerFlagBtn = document.getElementById("btn-flagged-focus");
    if (headerFlagBtn) {
      headerFlagBtn.addEventListener("click", () => window.openFlaggedStudio());
    }

    document.querySelectorAll(".flagged-scope-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        flaggedScope = btn.dataset.scope;
        document.querySelectorAll(".flagged-scope-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderFlaggedStudio(true);
      });
    });

    document.querySelectorAll(".flagged-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        flaggedMode = btn.dataset.fmode;
        document.querySelectorAll(".flagged-mode-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderFlaggedStudio(false);
      });
    });

    const loopBtn = document.getElementById("btn-flagged-loop-playlist");
    if (loopBtn) {
      loopBtn.addEventListener("click", () => {
        const pool = getFlaggedTracks(flaggedScope);
        if (!pool.length) return;
        const catKey = flaggedScope === "confused" ? "confused" : flaggedScope === "review" ? "review" : "flagged";
        if (!isLoopPlaylist) toggleLoopPlaylist();
        setDeckCategory(catKey, true);
        playTrack(pool[0], "cue", false);
      });
    }

    const fcBtn = document.getElementById("btn-flagged-drill-flashcards");
    if (fcBtn) {
      fcBtn.addEventListener("click", () => {
        activateTab("view-notes");
        setStudySubMode("flashcards");
        fcChapter = "all";
        fcSlide = "all";
        fcType = "all";
        fcStatus = "flagged_tracks";
        const chSel = document.getElementById("fc-chapter-filter");
        const stSel = document.getElementById("fc-status-filter");
        const tpSel = document.getElementById("fc-type-filter");
        if (chSel) chSel.value = "all";
        if (stSel) stSel.value = "flagged_tracks";
        if (tpSel) tpSel.value = "all";
        populateFlashcardSlideOptions();
        buildFlashcardQueue(false);
      });
    }

    const clearBtn = document.getElementById("btn-flagged-clear-all");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        const pool = getFlaggedTracks(flaggedScope);
        if (!pool.length) return;
        pool.forEach((t) => { delete state.trackStatus[t.id]; });
        saveState();
        renderTrackLibrary();
        renderFlaggedStudio(true);
        if (fcStatus === "flagged_tracks") buildFlashcardQueue(false);
      });
    }

    renderFlaggedStudio(true);
  }

  function activateTab(targetId) {
    const tabs = document.querySelectorAll(".nav-tab");
    const sections = document.querySelectorAll(".view-section");
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.target === targetId));
    sections.forEach((s) => s.classList.toggle("active", s.id === targetId));
    if (targetId === "view-flagged") {
      renderFlaggedStudio(true);
    }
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
        if (activeId === "view-notes" && studySubMode === "flashcards") {
          if (fcInteractMode === "mcq" && fcMcqAnswered) window.advanceAfterMcq();
          else if (fcInteractMode === "flip") window.flipFlashcard();
        } else {
          toggleDeckPlayPause();
        }
      } else if ((e.key === "f" || e.key === "F") && activeId === "view-notes" && studySubMode === "flashcards" && fcInteractMode === "flip") {
        window.flipFlashcard();
      } else if ((e.key === "h" || e.key === "H") && activeId === "view-notes" && studySubMode === "flashcards" && fcInteractMode === "flip" && !fcFlipped) {
        window.toggleFlashcardHint();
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
        if (studySubMode === "flashcards") window.stepFlashcard(-1);
        else if (studySubMode === "visuals") window.stepSlide(-1);
      } else if (e.key === "ArrowRight" && activeId === "view-notes") {
        e.preventDefault();
        if (studySubMode === "flashcards") window.stepFlashcard(1);
        else if (studySubMode === "visuals") window.stepSlide(1);
      } else if (["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (activeId === "view-notes" && studySubMode === "flashcards") {
          if (fcInteractMode === "mcq" && !fcMcqAnswered) {
            window.submitFlashcardMcq(idx);
          } else if (fcInteractMode === "flip" && fcFlipped) {
            if (e.key === "1") window.gradeFlashcard("again");
            else if (e.key === "2") window.gradeFlashcard("hard");
            else if (e.key === "3") window.gradeFlashcard("known");
          }
        } else if (activeId === "view-blind-quiz" && !listeningAnswered) {
          handleListeningAnswer(idx);
        } else if (activeId === "view-flagged" && flaggedMode === "drill" && !flaggedAnswered) {
          window.handleFlaggedAnswer(idx);
        } else if (activeId === "view-mock-exam" && examSession && !examSession.answered) {
          window.submitExamAnswer(idx);
        }
      } else if (e.key === "n" || e.key === "N" || e.key === "Enter") {
        if (activeId === "view-notes" && studySubMode === "flashcards") {
          if (fcInteractMode === "mcq" && fcMcqAnswered) {
            window.advanceAfterMcq();
          } else if (fcInteractMode === "flip" && e.key === "Enter") {
            window.flipFlashcard();
          }
        } else if (activeId === "view-blind-quiz") {
          startNextListeningQuestion();
        } else if (activeId === "view-flagged" && flaggedMode === "drill") {
          window.startNextFlaggedQuestion(true);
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
    const autoFlagBtn = document.getElementById("btn-auto-flag-misses");
    if (autoFlagBtn) {
      autoFlagBtn.addEventListener("click", () => {
        state.autoFlagMisses = !state.autoFlagMisses;
        saveState();
      });
    }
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

    initFlashcardStudio();

    const examChSel = document.getElementById("exam-chapter-select");
    if (examChSel) {
      examChSel.innerHTML = CHAPTERS.map((ch) => {
        const cnt = THEORY_QS.filter((q) => q.chapter === ch.key).length;
        return `<option value="${ch.key}">${escHtml(ch.label)} (${cnt} Qs)</option>`;
      }).join("");
    }
    const startChBtn = document.getElementById("btn-start-chapter-drill");
    if (startChBtn && examChSel) {
      startChBtn.addEventListener("click", () => window.startExamMode(`chapter:${examChSel.value}`));
    }

    buildExamSession("theory25");
    initFlaggedStudio();

    const initialTarget = TRACKS[0];
    currentTrack = initialTarget;
    setDeckCategory("all", false);
    setupListeningQuestionForTrack(initialTarget, false);
    updateBlindCurtain();
    updateDeckLabels("cue", 0);
  });
})();
