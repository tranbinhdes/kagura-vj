import type {
  AiBackendMode,
  AiGenreProfile,
  AudioSourceMode,
  CrowdHypeId,
  CssVisualEngineMode,
  DropImpactStyle,
  EmotionalArc,
  MoodId,
  OverlayGroup,
  PostFxMode,
  SongSection,
  TransitionType
} from '../shared/types';

export type UiLang = 'vi' | 'en';
export type ControlTabId = 'scenes' | 'overlay' | 'hype' | 'ai_motion' | 'system';

export interface UiLabels {
  versionCorner: string;
  header: {
    bpm: string;
    tap: string;
    tapHint: string;
    wasapi: string;
    web: string;
    saved: string;
    saving: string;
    audioJumpHint: string;
    openStage: string;
    stageLive: string;
    fullscreen: string;
    fullscreenOn: string;
    fullscreenPopupHint: string;
    blackout: string;
    restoreStage: string;
    blackoutHint: string;
  };
  tabs: Record<ControlTabId, string>;
  left: {
    quickOverlay: string;
    quickAi: string;
    shortcutHint: string;
    blackoutActive: string;
    moodTitle: string;
    moodPinned: string;
    moodAuto: string;
    moodSuggestPrefix: string;
    pinMood: string;
    testDrop: string;
    testingDrop: string;
    presetsTitle: string;
    presetsCountSuffix: string;
    presetPlaceholder: string;
    savePreset: string;
    autoMix: string;
    updatePreset: string;
    deletePreset: string;
    builtInTag: string;
    customTag: string;
  };
  scenes: {
    shadersTitle: string;
    shadersUnit: string;
    autoCycle: string;
    autoCycleEvery: string;
    autoCyclePaused: string;
    autoCycleOff: string;
    transitionTitle: string;
    transitions: Record<TransitionType, string>;
    beatLevelTitle: string;
    beatLevels: Record<'off' | 'gentle' | 'balanced' | 'heavy' | 'ai', string>;
    beatManual: string;
    beatAi: string;
    paletteTitle: string;
    autoPalette: string;
    randomPalette: string;
    postFxTitle: string;
    aiAutoLabel: string;
    postFx: Record<PostFxMode, string>;
  };
  overlay: {
    brandCardTitle: string;
    showOverlay: string;
    displayModeTitle: string;
    modeText: string;
    modeLogo: string;
    saveBrand: string;
    revertBrand: string;
    unsavedBrand: string;
    savedBrand: string;
    djText: string;
    subtext: string;
    uploadLogo: string;
    sampleLogo: string;
    logoPngSvgOnly: string;
    styleCardTitle: string;
    beatLevelTitle: string;
    aiMoodSync: string;
    presetNamePlaceholder: string;
    savePreset: string;
    deletePreset: string;
    autoFx: string;
    cyclePaused: string;
    scopeAll: string;
    scopeGroup: string;
    bars4: string;
    bars8: string;
    groups: Record<OverlayGroup, string>;
    beatBounce: string;
    postFxToggle: string;
  };
  hype: {
    title: string;
    shortcutHint: string;
    pads: Record<CrowdHypeId, string>;
    kinds: Record<'oneshot' | 'hold' | 'toggle', string>;
    dropStyleTitle: string;
    dropStyles: Record<DropImpactStyle, string>;
    shoutoutTitle: string;
  };
  aiMotion: {
    aiTitle: string;
    backends: Record<AiBackendMode, string>;
    genres: Record<AiGenreProfile, string>;
    sections: Record<SongSection, string>;
    arcs: Record<EmotionalArc, string>;
    moodNames: Record<MoodId, string>;
    suggestBtn: string;
    analyzingBtn: string;
    autoCoPilot: string;
    syncMatrixTitle: string;
    syncBgBounce: string;
    syncOverlayMood: string;
    ollamaOnline: string;
    ollamaStandby: string;
    ollamaAutoModel: string;
    wakeOllama: string;
    wakingOllama: string;
    vramSaver: string;
    cacheUnit: string;
    aiMoodPrefix: string;
    defaultReasonEmbedded: string;
    defaultReasonAcoustic: string;
    defaultReasonOllama: string;
    motionTitle: string;
    speedSync: string;
    cssEngine: {
      label: string;
      modes: Record<CssVisualEngineMode, string>;
    };
  };
  system: {
    audioTitle: string;
    audioSources: Record<AudioSourceMode, string>;
    demoHint: string;
    chooseMixset: string;
    changeMixset: string;
    pickMixsetHint: string;
    play: string;
    pause: string;
    noFile: string;
    volume: string;
    wasapiHint: string;
    defaultOutput: string;
    refresh: string;
    screenAudioHint: string;
    inputDevice: string;
    defaultDevice: string;
    defaultDeviceSuffix: string;
    tapBpm: string;
    demoAudible: string;
    languageTitle: string;
    langVi: string;
    langEn: string;
    safeStrobe: string;
    safeStrobeOn: string;
    safeStrobeOff: string;
    igpuMode: string;
    igpuDesc: string;
    adaptiveTitle: string;
    adaptiveModes: Record<'auto' | 'suggest' | 'manual', string>;
    renderScaleTitle: string;
    targetFpsTitle: string;
    apply: string;
    close: string;
    resetDefaults: string;
  };
  sliders: {
    audioSensitivity: string;
    effectIntensity: string;
    bgRelease: string;
    hueShift: string;
    textSize: string;
    logoSize: string;
    baseSpeed: string;
    speedReact: string;
    resetHint: string;
  };
  about: {
    buttonLabel: string;
    authorBadge: string;
    versionTooltip: string;
    modalTitle: string;
    copyright: string;
    tabs: Record<'overview' | 'ai_system' | 'shortcuts' | 'legal', string>;
    summary: string;
    specsTitle: string;
    specs: { label: string; value: string }[];
    highlightsTitle: string;
    highlights: string[];
    aiTitle: string;
    aiModes: { name: string; badge: string; desc: string }[];
    dspTitle: string;
    dspBody: string;
    reqTitle: string;
    reqItems: { label: string; value: string }[];
    shortcutsTitle: string;
    shortcuts: { key: string; action: string }[];
    stageTip: string;
    copyrightTitle: string;
    copyrightBody: string;
    disclaimerTitle: string;
    disclaimers: { title: string; body: string }[];
    closeBtn: string;
  };
}

export const UI_LABELS: Record<UiLang, UiLabels> = {
  vi: {
    versionCorner: 'Kagura VJ v2.5.2 · Portable AI',
    header: {
      bpm: 'BPM',
      tap: 'Tap',
      tapHint: 'Nhấp liên tiếp theo nhịp nhạc để bắt BPM thủ công',
      wasapi: 'WASAPI',
      web: 'Web',
      saved: 'Tự lưu',
      saving: 'Đang lưu',
      audioJumpHint: 'Nhấp để mở nhanh cài đặt Nguồn âm thanh',
      openStage: 'Mở sân khấu',
      stageLive: 'Sân khấu mở',
      fullscreen: 'Toàn màn hình',
      fullscreenOn: 'Thoát toàn màn',
      fullscreenPopupHint: 'Toàn màn hình: hãy cho phép popup Stage',
      blackout: 'Tắt hình',
      restoreStage: 'Mở lại hình',
      blackoutHint: 'Nhấp hoặc nhấn B để tắt hình ngay (Shift+B để mờ dần)'
    },
    tabs: {
      scenes: 'Cảnh nền & Màu',
      overlay: 'Chữ & Logo',
      hype: 'Sân khấu & Hype',
      ai_motion: 'AI & Nhịp độ',
      system: 'Âm thanh & Hệ thống'
    },
    left: {
      quickOverlay: 'Chữ/Logo',
      quickAi: 'AI tự phối',
      shortcutHint: 'Phím: 1–6 Mood · Q–L Hype · P Màu · X Hậu kỳ · \\ Đổi FX',
      blackoutActive: 'Đang tắt hình sân khấu',
      moodTitle: 'Cảm xúc',
      moodPinned: 'Đã ghim',
      moodAuto: 'Tự theo nhạc',
      moodSuggestPrefix: 'Gợi ý',
      pinMood: 'Ghim',
      testDrop: 'Thử Drop',
      testingDrop: 'Đang chạy Drop',
      presetsTitle: 'Preset sân khấu',
      presetsCountSuffix: 'mẫu',
      presetPlaceholder: 'Tên preset mới',
      savePreset: 'Lưu mẫu',
      autoMix: 'Tự phối',
      updatePreset: 'Cập nhật',
      deletePreset: 'Xoá',
      builtInTag: 'Mặc định',
      customTag: 'Cá nhân'
    },
    scenes: {
      shadersTitle: 'Hình nền Shader',
      shadersUnit: 'mẫu',
      autoCycle: 'Tự đổi',
      autoCycleEvery: 'Mỗi 8 nhịp',
      autoCyclePaused: 'Tạm dừng',
      autoCycleOff: 'Đang tắt',
      transitionTitle: 'Chuyển cảnh',
      transitions: {
        crossfade: 'Mờ dần',
        hardcut: 'Cắt gắt',
        mangawipe: 'Quét manga'
      },
      beatLevelTitle: 'Mức đập nền',
      beatLevels: {
        off: 'Tắt',
        gentle: 'Nhẹ êm',
        balanced: 'Vừa phải',
        heavy: 'Mạnh',
        ai: 'AI Mood'
      },
      beatManual: 'Thủ công',
      beatAi: 'AI theo Mood',
      paletteTitle: 'Bảng màu',
      autoPalette: 'Tự theo cảm xúc',
      randomPalette: 'Ngẫu nhiên',
      postFxTitle: 'Hậu kỳ Post-FX',
      aiAutoLabel: 'AI tự động',
      postFx: {
        bloom: 'Phát sáng neon',
        clean: 'Sạch',
        glitch: 'Nhiễu cyber',
        kaleidoscope: 'Vạn hoa',
        anime_cel: 'Tranh cel',
        drop_warp: 'Biến dạng Drop',
        drop_laser: 'Laser sân khấu',
        drop_prism: 'Lăng kính chấn',
        drop_strobe: 'Chớp cắt nhịp'
      }
    },
    overlay: {
      brandCardTitle: 'Thương hiệu Chữ & Logo',
      showOverlay: 'Hiện lớp phủ',
      displayModeTitle: 'Chế độ',
      modeText: 'Chữ DJ',
      modeLogo: 'Hình Logo',
      saveBrand: 'Lưu Chữ & Logo',
      revertBrand: 'Hoàn tác',
      unsavedBrand: 'Chưa lưu',
      savedBrand: 'Đã lưu',
      djText: 'Tên DJ',
      subtext: 'Dòng phụ',
      uploadLogo: 'Tải PNG/SVG',
      sampleLogo: 'Logo mẫu',
      logoPngSvgOnly: 'Logo: chỉ hỗ trợ PNG/SVG',
      styleCardTitle: 'Mẫu & Hiệu ứng biểu diễn',
      beatLevelTitle: 'Mức đập chữ/logo',
      aiMoodSync: 'Theo Mood AI',
      presetNamePlaceholder: 'Tên mẫu FX mới',
      savePreset: 'Lưu mẫu',
      deletePreset: 'Xoá mẫu',
      autoFx: 'Tự đổi FX',
      cyclePaused: 'Tạm dừng',
      scopeAll: 'Tất cả 78',
      scopeGroup: 'Trong nhóm',
      bars4: '4 nhịp',
      bars8: '8 nhịp',
      groups: {
        neon: 'Neon',
        kinetic: 'Kinetic',
        zen: 'Zen',
        fx3d: '3D',
        drop: 'Drop impact'
      },
      beatBounce: 'Đập theo nhịp',
      postFxToggle: 'Hậu kỳ Post-FX'
    },
    hype: {
      title: 'Kích hoạt sân khấu',
      shortcutHint: '3 hàng phím Q–R · A–F · G–L đúng vị trí bàn phím',
      pads: {
        countdown_drop: 'Đếm ngược Drop',
        hands_up: 'Giơ tay lên',
        jump: 'Nhảy lên',
        make_noise: 'Hò reo cùng DJ',
        whiteout_strobe: 'Chớp trắng sân khấu',
        sakura_burst: 'Bão hoa anh đào',
        katana_slash: 'Chém tia katana',
        domain_darken: 'Lãnh địa hắc ám',
        speedline_hyper: 'Tăng tốc siêu thanh',
        dj_shoutout: 'Lời chào DJ',
        encore: 'Biểu diễn thêm',
        laser_fan_drop: 'Quạt laser Drop',
        shockwave_drop: 'Sóng xung kích Drop'
      },
      kinds: {
        oneshot: '1 chạm',
        hold: 'Giữ phím',
        toggle: 'Bật tắt'
      },
      dropStyleTitle: 'Kiểu bùng nổ Drop',
      dropStyles: {
        auto: 'Tự động',
        laser: 'Laser sân khấu',
        prism: 'Lăng kính chấn',
        strobe: 'Chớp cắt nhịp'
      },
      shoutoutTitle: 'Nội dung lời chào DJ (Phím H)'
    },
    aiMotion: {
      aiTitle: 'Đạo diễn AI VJ',
      backends: {
        embedded_neural: 'Neural nhúng sẵn',
        acoustic_fast: 'Acoustic 10Hz',
        ollama_local: 'Ollama cục bộ'
      },
      genres: {
        melodic: 'Melodic',
        edm_hard: 'EDM mạnh',
        ambient: 'Ambient êm'
      },
      sections: {
        intro: 'Mở đầu',
        verse: 'Nhịp vừa',
        breakdown: 'Lắng dịu',
        buildup: 'Dồn nhịp',
        drop: 'Drop bùng nổ',
        chorus: 'Cao trào',
        outro: 'Kết bài'
      },
      arcs: {
        intro_calm: 'Mở đầu êm',
        warm_rise: 'Dâng ấm',
        tension: 'Tích tụ',
        euphoric_release: 'Thăng hoa',
        afterglow: 'Dư âm',
        heavy_turn: 'Bass tối',
        cooldown: 'Lắng dịu'
      },
      moodNames: {
        zen: 'Zen',
        cyberpunk: 'Cyberpunk',
        action: 'Action',
        euphoric: 'Euphoric',
        dark: 'Dark',
        retro: 'Retro'
      },
      suggestBtn: 'Gợi ý phối cảnh',
      analyzingBtn: 'Đang phân tích…',
      autoCoPilot: 'Tự phối cao trào',
      syncMatrixTitle: 'Đồng bộ phụ trợ theo AI',
      syncBgBounce: 'Đập nền theo Mood AI',
      syncOverlayMood: 'Đổi mẫu Chữ theo Mood AI',
      ollamaOnline: 'Trực tuyến',
      ollamaStandby: 'Chờ sẵn',
      ollamaAutoModel: 'Tự chọn model nhẹ',
      wakeOllama: 'Bật Ollama',
      wakingOllama: 'Đang bật…',
      vramSaver: 'Tiết kiệm VRAM',
      cacheUnit: 'đệm',
      aiMoodPrefix: 'AI gợi ý: ',
      defaultReasonEmbedded: 'Mạng nơ-ron nhúng sẵn offline, chuyển cảnh ở cao trào và Drop, giữ nguyên thanh kéo',
      defaultReasonAcoustic: 'Acoustic 10Hz không tốn VRAM, chuyển cảnh ở cao trào và Drop, giữ nguyên thanh kéo',
      defaultReasonOllama: 'Ollama JSON cục bộ, chuyển cảnh ở cao trào và Drop, giữ nguyên thanh kéo',
      motionTitle: 'Tốc độ chuyển động Shader (AE Timewarp)',
      speedSync: 'Nhanh chậm theo nhịp',
      cssEngine: {
        label: 'CSS Visual',
        modes: {
          auto: 'Tự động',
          subtle: 'Nhẹ',
          off: 'Tắt'
        }
      }
    },
    system: {
      audioTitle: 'Nguồn âm thanh',
      audioSources: {
        demo: 'Giả lập',
        loopback: 'Âm thanh màn hình',
        external: 'Line-in / Mixer',
        mixset: 'File mixset'
      },
      demoHint: 'Bộ phát xung nhịp thử nghiệm 128 BPM tích hợp sẵn — bật "Nghe âm giả lập" nếu muốn phát ra loa',
      chooseMixset: 'Chọn file nhạc',
      changeMixset: 'Đổi file nhạc',
      pickMixsetHint: 'Chọn file mixset để bắt đầu',
      play: 'Phát',
      pause: 'Tạm dừng',
      noFile: 'Chưa chọn file nhạc',
      volume: 'Âm lượng',
      wasapiHint: 'Thu trực tiếp âm thanh phát ra từ máy tính (Spotify, Rekordbox, trình duyệt) qua Rust WASAPI',
      defaultOutput: 'Đầu ra mặc định hệ thống',
      refresh: 'Làm mới',
      screenAudioHint: 'Chọn cửa sổ và bật chia sẻ âm thanh hệ thống',
      inputDevice: 'Thiết bị đầu vào (Line-in / Soundcard)',
      defaultDevice: 'Mặc định',
      defaultDeviceSuffix: ' (Mặc định)',
      tapBpm: 'Gõ nhịp BPM',
      demoAudible: 'Nghe âm giả lập',
      languageTitle: 'Ngôn ngữ giao diện',
      langVi: 'Tiếng Việt',
      langEn: 'English',
      safeStrobe: 'SafeStrobe an toàn mắt',
      safeStrobeOn: 'Giới hạn 3 Hz bảo vệ quang nhạy',
      safeStrobeOff: 'Tối đa 10 Hz khi cao trào',
      igpuMode: 'Chế độ iGPU',
      igpuDesc: 'Hạ nền giữ 60 FPS · Chữ chính luôn nét HD',
      adaptiveTitle: 'Chất lượng thích ứng',
      adaptiveModes: {
        auto: 'Tự động',
        suggest: 'Gợi ý',
        manual: 'Thủ công'
      },
      renderScaleTitle: 'Độ phân giải nền (Chữ HD)',
      targetFpsTitle: 'Khung hình mục tiêu',
      apply: 'Áp dụng',
      close: 'Đóng',
      resetDefaults: 'Khôi phục mặc định'
    },
    sliders: {
      audioSensitivity: 'Độ nhạy âm thanh',
      effectIntensity: 'Cường độ hình ảnh',
      bgRelease: 'Độ nhả về',
      hueShift: 'Xoay sắc độ',
      textSize: 'Kích thước chữ',
      logoSize: 'Kích thước logo',
      baseSpeed: 'Tốc độ chuyển động',
      speedReact: 'Độ nhạy tăng tốc',
      resetHint: 'Nhấp đúp hoặc nhấn Home để về mặc định'
    },
    about: {
      buttonLabel: 'Giới thiệu & Miễn trừ',
      authorBadge: 'Được tạo bởi Trần Bình',
      versionTooltip: 'Mở bảng Giới thiệu chi tiết, tác quyền Trần Bình & miễn trừ trách nhiệm',
      modalTitle: 'Giới thiệu KAGURA VJ · Phiên bản Hoàn thiện',
      copyright: '© 2026 Trần Bình · Được tạo bởi Trần Bình. Bảo lưu mọi quyền.',
      tabs: {
        overview: 'Tổng quan',
        ai_system: 'AI & Hệ thống',
        shortcuts: 'Phím tắt',
        legal: 'Tác quyền & Miễn trừ'
      },
      summary:
        'KAGURA VJ v2.5.2 là hệ thống trình diễn thị giác thời gian thực (Real-time VJ Performance Engine) được thiết kế chuyên biệt cho DJ, sự kiện âm nhạc và sân khấu LED. Phần mềm kết hợp sức mạnh xử lý âm thanh gốc bằng Rust với đồ họa WebGL2 GLSL ES 3.00, chữ/logo sắc nét 1:1 và trợ lý AI Co-Pilot vận hành hoàn toàn cục bộ.',
      specsTitle: 'Thông số kỹ thuật cốt lõi',
      specs: [
        { label: 'Phiên bản', value: 'KAGURA VJ v2.5.2 · Portable AI' },
        { label: 'Tác giả & Bản quyền', value: 'Trần Bình (© 2026)' },
        { label: 'Nền tảng lõi', value: 'Rust + Tauri v2 + React + TypeScript' },
        { label: 'Động cơ đồ họa', value: 'WebGL2 GLSL ES 3.00 + Hybrid CSS Visual Engine 60 FPS' },
        { label: 'Động cơ âm thanh', value: 'Rust WASAPI Loopback DSP (FFT 64 dải, độ trễ cực thấp)' },
        { label: 'Độ ổn định dài giờ', value: 'Tự động phục hồi WebGL2 Context-Loss & tối ưu iGPU D3D11' }
      ],
      highlightsTitle: 'Tính năng nổi bật đã tích hợp',
      highlights: [
        '166+ Shader GLSL ES 3.00 chia theo 6 Mood (Thiền, Cyberpunk, Hành động, Thăng hoa, U tối, Retro), 12+ bảng màu và 9 chế độ Post-FX (Bloom, Glitch, Kaleidoscope, Anime Cel + 4 chế độ Drop).',
        '78 hiệu ứng Chữ & Logo 1:1 sắc nét (Tight-Band + Full-Frame cấp phát cố định 0 lag), chống chìm chữ Painter\'s Order trên mọi nền sáng/tối.',
        '13 nút Crowd Hype (One-shot / Hold / Toggle) và 5 lớp Hybrid CSS Visual Engine chạy mượt 60 FPS không gây re-render giao diện.',
        'Cửa sổ Stage đa màn hình có thanh tiêu đề Windows chuẩn, kéo thả trực tiếp sang máy chiếu/màn hình phụ và bấm F11 bung toàn màn hình không viền.'
      ],
      aiTitle: 'Kiến trúc AI Co-Pilot (3 chế độ linh hoạt)',
      aiModes: [
        {
          name: 'Embedded Neural AI',
          badge: 'Mặc định · Offline 100%',
          desc: 'Mạng nơ-ron tích hợp sẵn trực tiếp bên trong tệp thực thi Rust, tự động phối Mood/Shader/Drop theo cấu trúc bài nhạc mà không cần cài thêm phần mềm hay kết nối Internet.'
        },
        {
          name: 'Acoustic Fast AI',
          badge: 'Phản xạ < 1 ms',
          desc: 'Bộ máy phân tích quy tắc âm học siêu nhẹ, ưu tiên tốc độ phản hồi tức thời cho máy cấu hình thấp hoặc các set nhạc tiết tấu cực nhanh.'
        },
        {
          name: 'Local Ollama AI (LLM)',
          badge: 'Tuỳ chọn nâng cao',
          desc: 'Kết nối máy chủ Ollama cục bộ (127.0.0.1:11434) với model nhẹ như qwen2.5:3b hoặc llama3.2:latest để biên đạo cảnh thông minh, đi kèm bộ lọc chống ảo giác 0%.'
        }
      ],
      dspTitle: 'Bộ phân tích âm thanh Rust WASAPI Loopback DSP',
      dspBody:
        'Thu trực tiếp luồng âm thanh hệ thống Windows (WASAPI Loopback) hoặc Micro/Line-in, tách riêng dải Sub/Kick/Bass bằng bộ lọc SVF chuyên dụng (0% nhiễu giọng hát/vocal) và tự động nhận diện BPM cùng 7 phân đoạn bài nhạc: Intro, Verse, Breakdown, Buildup, Drop, Chorus và Outro.',
      reqTitle: 'Yêu cầu hệ thống & Khuyến nghị trình diễn',
      reqItems: [
        { label: 'Hệ điều hành', value: 'Windows 10/11 (64-bit) · macOS 12+ (Apple Silicon/Intel) · Linux (Ubuntu/Debian/Fedora/Arch)' },
        { label: 'Đồ họa & Runtime', value: 'GPU hỗ trợ Direct3D 11 / Metal / OpenGL (WebGL2) · WebView2 / WKWebView / WebKit2GTK' },
        { label: 'Bộ nhớ RAM', value: 'Tối thiểu 4 GB (Khuyến nghị 8 GB+ nếu bật thêm Local Ollama LLM)' },
        { label: 'Tối ưu iGPU', value: 'Bật Chế độ iGPU + Tỷ lệ nền 67% trên Intel UHD/Iris để giữ vững 60 FPS và chữ HD' }
      ],
      shortcutsTitle: 'Bảng phím tắt biểu diễn trực tiếp',
      shortcuts: [
        { key: 'F11', action: 'Bật / tắt toàn màn hình không viền cho cửa sổ Stage (hoạt động ở cả Control & Stage)' },
        { key: 'Esc', action: 'Thoát toàn màn hình Stage · Xoá nhanh hiệu ứng Hype · Đóng hộp thoại' },
        { key: 'Space', action: 'Bật / tắt nhanh Chữ & Logo chính (Main Text / Logo)' },
        { key: 'B / Shift+B', action: 'Tắt đen sân khấu tức thì (Blackout) / Mờ dần mượt (Smooth Fade)' },
        { key: '1 – 6', action: 'Chuyển nhanh 6 Mood sân khấu (Thiền, Cyberpunk, Hành động, Thăng hoa, U tối, Retro)' },
        { key: 'Q – L', action: 'Kích hoạt 13 hiệu ứng Crowd Hype (One-shot, Nhấn giữ, Bật/tắt)' },
        { key: 'P / Shift+P', action: 'Chuyển tiến / lùi bảng màu sân khấu (Color Palette)' },
        { key: 'X / \\ / T', action: 'Đổi chế độ Post-FX (X) · Đổi hiệu ứng chữ (\\) · Bật/tắt nhịp chữ (T)' },
        { key: '[ / ]', action: 'Chuyển nhanh Preset Chữ/Logo trước / kế tiếp' },
        { key: 'Alt + 1..5', action: 'Chuyển nhanh 5 khu vực điều khiển (Cảnh, Chữ/Logo, Hype, AI, Hệ thống)' }
      ],
      stageTip:
        'Mẹo đa màn hình: Bấm "Mở Stage" -> kéo thanh tiêu đề (hoặc kéo trực tiếp trên vùng nền video) sang màn hình phụ/máy chiếu -> bấm F11 hoặc nhấp đúp để bung toàn màn hình không viền.',
      copyrightTitle: 'Thông tin tác quyền (Copyright)',
      copyrightBody:
        'KAGURA VJ được thiết kế, phát triển và hoàn thiện bởi tác giả Trần Bình (© 2026 Trần Bình). Mọi quyền đối với mã nguồn, thiết kế giao diện, hiệu ứng đồ họa và tài liệu đi kèm được bảo lưu. Không được phép sao chép thương mại hoặc mạo danh tác giả khi chưa có sự đồng ý bằng văn bản.',
      disclaimerTitle: 'Miễn trừ trách nhiệm (Legal Disclaimer)',
      disclaimers: [
        {
          title: '1. Cảnh báo nhạy cảm ánh sáng & động kinh quang học (Photosensitivity / Strobe)',
          body: 'Phần mềm tạo ra các chuyển động hình ảnh tốc độ cao, tương phản mạnh và ánh sáng nhấp nháy có thể gây khó chịu, hoa mắt hoặc kích phát cơn động kinh ở người nhạy cảm ánh sáng. Người vận hành có trách nhiệm luôn bật chế độ An toàn Strobe (≤ 3 Hz) và thông báo cho khán giả khi trình chiếu công cộng.'
        },
        {
          title: '2. Miễn trừ trách nhiệm vận hành trực tiếp (AS-IS / No Warranty)',
          body: 'Phần mềm được cung cấp nguyên trạng ("AS IS"), không kèm cam kết bảo đảm tuyệt đối cho mọi cấu hình phần cứng. Tác giả Trần Bình không chịu trách nhiệm pháp lý hay bồi thường đối với sự cố gián đoạn thiết bị, driver GPU, dây tín hiệu màn hình/âm thanh hoặc thiệt hại gián tiếp phát sinh trong sự kiện trực tiếp. Luôn chạy kiểm tra kỹ thuật (Sound/Visual Check) trước giờ biểu diễn.'
        },
        {
          title: '3. Bản quyền nội dung người dùng & Khuyến cáo AI Co-Pilot',
          body: 'Người dùng hoàn toàn chịu trách nhiệm pháp lý đối với bản quyền của mọi logo, tên nghệ danh, hình ảnh, văn bản và nguồn âm thanh đưa vào phần mềm. Các đề xuất chuyển cảnh từ AI Co-Pilot (Embedded Neural / Acoustic / Ollama) chỉ mang tính hỗ trợ nghệ thuật.'
        },
        {
          title: '4. Quyền riêng tư & Vận hành 100% cục bộ (Offline-First Privacy)',
          body: 'KAGURA VJ xử lý âm thanh, đồ họa và AI hoàn toàn cục bộ trên máy tính người dùng, không thu thập dữ liệu cá nhân, không gửi âm thanh hay cấu hình lên máy chủ bên ngoài.'
        }
      ],
      closeBtn: 'Đã hiểu · Đóng'
    }
  },
  en: {
    versionCorner: 'Kagura VJ v2.5.2 · Portable AI',
    header: {
      bpm: 'BPM',
      tap: 'Tap',
      tapHint: 'Click repeatedly in time with the music to tap BPM',
      wasapi: 'WASAPI',
      web: 'Web',
      saved: 'Saved',
      saving: 'Saving',
      audioJumpHint: 'Click to jump to Audio input settings',
      openStage: 'Open stage',
      stageLive: 'Stage live',
      fullscreen: 'Fullscreen',
      fullscreenOn: 'Exit fullscreen',
      fullscreenPopupHint: 'Fullscreen: allow Stage popup',
      blackout: 'Blackout',
      restoreStage: 'Restore stage',
      blackoutHint: 'Click or press B for instant blackout (Shift+B for smooth fade)'
    },
    tabs: {
      scenes: 'Scenes & Color',
      overlay: 'Text & Logo',
      hype: 'Stage & Hype',
      ai_motion: 'AI & Motion',
      system: 'Audio & System'
    },
    left: {
      quickOverlay: 'Overlay',
      quickAi: 'AI Auto',
      shortcutHint: 'Keys: 1–6 Mood · Q–L Hype · P Palette · X Post-FX · \\ Cycle FX',
      blackoutActive: 'Blackout active',
      moodTitle: 'Mood',
      moodPinned: 'Pinned',
      moodAuto: 'Auto follow',
      moodSuggestPrefix: 'Suggested',
      pinMood: 'Pin',
      testDrop: 'Test drop',
      testingDrop: 'Drop running',
      presetsTitle: 'Scene presets',
      presetsCountSuffix: 'presets',
      presetPlaceholder: 'New preset name',
      savePreset: 'Save',
      autoMix: 'Auto mix',
      updatePreset: 'Update',
      deletePreset: 'Delete',
      builtInTag: 'Built-in',
      customTag: 'Custom'
    },
    scenes: {
      shadersTitle: 'Shaders',
      shadersUnit: 'shaders',
      autoCycle: 'Auto-Cycle',
      autoCycleEvery: 'Every 8 bars',
      autoCyclePaused: 'Paused',
      autoCycleOff: 'Off',
      transitionTitle: 'Transition',
      transitions: {
        crossfade: 'Cross-fade',
        hardcut: 'Hard-cut',
        mangawipe: 'Manga-wipe'
      },
      beatLevelTitle: 'Background beat level',
      beatLevels: {
        off: 'Off',
        gentle: 'Gentle',
        balanced: 'Balanced',
        heavy: 'Heavy',
        ai: 'AI Mood'
      },
      beatManual: 'Manual',
      beatAi: 'AI Mood',
      paletteTitle: 'Color palette',
      autoPalette: 'Auto by mood',
      randomPalette: 'Random',
      postFxTitle: 'Post-FX mode',
      aiAutoLabel: 'AI Auto',
      postFx: {
        bloom: 'Neon bloom',
        clean: 'Clean',
        glitch: 'Cyber glitch',
        kaleidoscope: 'Kaleidoscope',
        anime_cel: 'Anime cel',
        drop_warp: 'Drop warp',
        drop_laser: 'Festival laser',
        drop_prism: 'Prism shockwave',
        drop_strobe: 'Impact split'
      }
    },
    overlay: {
      brandCardTitle: 'Stage Brand (Text & Logo)',
      showOverlay: 'Show Overlay',
      displayModeTitle: 'Mode',
      modeText: 'Text',
      modeLogo: 'Logo',
      saveBrand: 'Save Text & Logo',
      revertBrand: 'Revert',
      unsavedBrand: 'Unsaved',
      savedBrand: 'Saved',
      djText: 'DJ text',
      subtext: 'Subtext',
      uploadLogo: 'Upload PNG/SVG',
      sampleLogo: 'Sample logo',
      logoPngSvgOnly: 'Logo: PNG/SVG only',
      styleCardTitle: 'Style Presets & Effects',
      beatLevelTitle: 'Text/Logo beat level',
      aiMoodSync: 'AI Mood',
      presetNamePlaceholder: 'FX preset name',
      savePreset: 'Save preset',
      deletePreset: 'Delete preset',
      autoFx: 'Auto-FX',
      cyclePaused: 'Paused',
      scopeAll: 'All 78',
      scopeGroup: 'Group',
      bars4: '4 bars',
      bars8: '8 bars',
      groups: {
        neon: 'Neon',
        kinetic: 'Kinetic',
        zen: 'Zen',
        fx3d: '3D',
        drop: 'Drop impact'
      },
      beatBounce: 'Beat bounce',
      postFxToggle: 'Post-FX'
    },
    hype: {
      title: 'Crowd hype',
      shortcutHint: '3 keyboard-mirrored rows: Q–R · A–F · G–L',
      pads: {
        countdown_drop: '3-2-1 drop',
        hands_up: 'Hands up',
        jump: 'Jump',
        make_noise: 'Make some noise',
        whiteout_strobe: 'White-out strobe',
        sakura_burst: 'Sakura burst',
        katana_slash: 'Katana slash',
        domain_darken: 'Domain expansion',
        speedline_hyper: 'Hyperdrive',
        dj_shoutout: 'DJ shoutout',
        encore: 'Encore',
        laser_fan_drop: 'Laser fan drop',
        shockwave_drop: 'Shockwave drop'
      },
      kinds: {
        oneshot: 'One-shot',
        hold: 'Hold',
        toggle: 'Toggle'
      },
      dropStyleTitle: 'Drop impact style',
      dropStyles: {
        auto: 'Auto',
        laser: 'Festival laser',
        prism: 'Prism shockwave',
        strobe: 'Impact split'
      },
      shoutoutTitle: 'DJ shoutout text (Key H)'
    },
    aiMotion: {
      aiTitle: 'AI VJ Co-Pilot',
      backends: {
        embedded_neural: 'Embedded neural',
        acoustic_fast: 'Acoustic 10Hz',
        ollama_local: 'Ollama local'
      },
      genres: {
        melodic: 'Melodic',
        edm_hard: 'EDM / Hard',
        ambient: 'Ambient'
      },
      sections: {
        intro: 'Intro',
        verse: 'Verse',
        breakdown: 'Breakdown',
        buildup: 'Buildup',
        drop: 'Drop',
        chorus: 'Chorus',
        outro: 'Outro'
      },
      arcs: {
        intro_calm: 'Intro calm',
        warm_rise: 'Warm rise',
        tension: 'Tension',
        euphoric_release: 'Euphoric release',
        afterglow: 'Afterglow',
        heavy_turn: 'Heavy turn',
        cooldown: 'Cooldown'
      },
      moodNames: {
        zen: 'Zen',
        cyberpunk: 'Cyberpunk',
        action: 'Action',
        euphoric: 'Euphoric',
        dark: 'Dark',
        retro: 'Retro'
      },
      suggestBtn: 'AI suggest scene',
      analyzingBtn: 'Analyzing…',
      autoCoPilot: 'Auto co-pilot',
      syncMatrixTitle: 'AI Choreography Sync',
      syncBgBounce: 'AI Mood Bounce',
      syncOverlayMood: 'AI Mood Text FX',
      ollamaOnline: 'Online',
      ollamaStandby: 'Standby',
      ollamaAutoModel: 'Auto light model',
      wakeOllama: 'Wake Ollama',
      wakingOllama: 'Waking…',
      vramSaver: 'VRAM saver',
      cacheUnit: 'cache',
      aiMoodPrefix: 'AI mood: ',
      defaultReasonEmbedded: 'Embedded neural AI offline, switching on chorus and drop while locking sliders',
      defaultReasonAcoustic: 'Acoustic 10Hz zero-VRAM director, switching on chorus and drop while locking sliders',
      defaultReasonOllama: 'Local Ollama JSON director, switching on chorus and drop while locking sliders',
      motionTitle: 'Shader Motion Speed (AE Timewarp)',
      speedSync: 'Beat speed sync',
      cssEngine: {
        label: 'CSS Visual',
        modes: {
          auto: 'Auto',
          subtle: 'Subtle',
          off: 'Off'
        }
      }
    },
    system: {
      audioTitle: 'Audio input',
      audioSources: {
        demo: 'Demo',
        loopback: 'Screen Audio',
        external: 'External',
        mixset: 'Mixset'
      },
      demoHint: 'Built-in 128 BPM test synth — enable "Demo audible" if you want speaker output',
      chooseMixset: 'Choose audio',
      changeMixset: 'Change audio',
      pickMixsetHint: 'Pick a mixset file to start',
      play: 'Play',
      pause: 'Pause',
      noFile: 'No audio selected',
      volume: 'Volume',
      wasapiHint: 'Direct system audio capture (Spotify, Rekordbox, browser) via Rust WASAPI loopback',
      defaultOutput: 'Default system output',
      refresh: 'Refresh',
      screenAudioHint: 'Pick a screen and enable system audio sharing',
      inputDevice: 'Input device (Line-in / Soundcard)',
      defaultDevice: 'Default',
      defaultDeviceSuffix: ' (Default)',
      tapBpm: 'Tap BPM',
      demoAudible: 'Demo audible',
      languageTitle: 'Interface language',
      langVi: 'Tiếng Việt',
      langEn: 'English',
      safeStrobe: 'SafeStrobe protection',
      safeStrobeOn: 'Capped at 3 Hz for photosensitive safety',
      safeStrobeOff: 'Up to 10 Hz during peak drops',
      igpuMode: 'iGPU mode',
      igpuDesc: 'Lowers bg for 60 FPS · Main text stays HD',
      adaptiveTitle: 'Adaptive quality',
      adaptiveModes: {
        auto: 'Auto',
        suggest: 'Suggest',
        manual: 'Manual'
      },
      renderScaleTitle: 'Background scale (HD text)',
      targetFpsTitle: 'Target FPS',
      apply: 'Apply',
      close: 'Close',
      resetDefaults: 'Reset defaults'
    },
    sliders: {
      audioSensitivity: 'Audio sensitivity',
      effectIntensity: 'Effect intensity',
      bgRelease: 'Bounce release',
      hueShift: 'Hue shift',
      textSize: 'Text size',
      logoSize: 'Logo size',
      baseSpeed: 'Motion speed',
      speedReact: 'Speed reactivity',
      resetHint: 'Double-click or press Home to reset to default'
    },
    about: {
      buttonLabel: 'About & Legal',
      authorBadge: 'Created by Trần Bình',
      versionTooltip: 'Open detailed About center, Trần Bình copyright & legal disclaimer',
      modalTitle: 'About KAGURA VJ · Complete Edition',
      copyright: '© 2026 Trần Bình · Created by Trần Bình. All rights reserved.',
      tabs: {
        overview: 'Overview',
        ai_system: 'AI & System',
        shortcuts: 'Shortcuts',
        legal: 'Copyright & Legal'
      },
      summary:
        'KAGURA VJ v2.5.2 is a real-time live visual performance engine crafted for DJs, music events, and LED stage walls. It combines a native Rust audio DSP engine with WebGL2 GLSL ES 3.00 shaders, crisp 1:1 Main Text/Logo rendering, and local offline-first AI Co-Pilot choreography.',
      specsTitle: 'Core Specifications',
      specs: [
        { label: 'Version', value: 'KAGURA VJ v2.5.2 · Portable AI' },
        { label: 'Author & Copyright', value: 'Trần Bình (© 2026)' },
        { label: 'Core Stack', value: 'Rust + Tauri v2 + React + TypeScript' },
        { label: 'Graphics Engine', value: 'WebGL2 GLSL ES 3.00 + 60-FPS Hybrid CSS Visual Engine' },
        { label: 'Audio Engine', value: 'Native Rust WASAPI Loopback DSP (64-band FFT, ultra-low latency)' },
        { label: 'Long-Set Resilience', value: 'Automatic WebGL2 Context-Loss recovery & Intel iGPU D3D11 tuning' }
      ],
      highlightsTitle: 'Key Capabilities',
      highlights: [
        '166+ GLSL ES 3.00 shaders across 6 Moods (Zen, Cyberpunk, Action, Euphoric, Dark, Retro), 12+ palettes, and 9 Post-FX modes (Bloom, Glitch, Kaleidoscope, Anime Cel + 4 Drop modes).',
        '78 crisp 1:1 Text & Logo effects (zero-reallocation Tight-Band + Full-Frame dual buffers) with Painter\'s Order contrast guarantees on bright and dark shaders.',
        '13 Crowd Hype triggers (One-shot / Hold / Toggle) and 5 zero-re-render Hybrid CSS Visual Engine layers at 60 FPS.',
        'Multi-monitor Stage popup with native Windows title bar, drag-anywhere canvas movement, and F11 borderless fullscreen toggle.'
      ],
      aiTitle: 'AI Co-Pilot Architecture (3 Flexible Modes)',
      aiModes: [
        {
          name: 'Embedded Neural AI',
          badge: 'Default · 100% Offline',
          desc: 'Built-in neural classifier compiled directly into the Rust binary for automatic Mood/Shader/Drop choreography with zero external dependencies or internet.'
        },
        {
          name: 'Acoustic Fast AI',
          badge: '< 1 ms Latency',
          desc: 'Ultra-lightweight deterministic acoustic ruleset tuned for instant beat response on low-power laptops and rapid BPM transitions.'
        },
        {
          name: 'Local Ollama AI (LLM)',
          badge: 'Optional Advanced',
          desc: 'Connects to local Ollama (127.0.0.1:11434) running lightweight models such as qwen2.5:3b or llama3.2:latest with a 0%-hallucination canonical ID sanitizer.'
        }
      ],
      dspTitle: 'Native Rust WASAPI Loopback DSP',
      dspBody:
        'Captures Windows system audio (WASAPI Loopback) or Mic/Line-in directly in Rust, isolates Sub/Kick/Bass with dedicated SVF filters (0% vocal bleed), and tracks live BPM plus 7 musical sections: Intro, Verse, Breakdown, Buildup, Drop, Chorus, and Outro.',
      reqTitle: 'System Requirements & Live Recommendations',
      reqItems: [
        { label: 'Operating System', value: 'Windows 10/11 (64-bit) · macOS 12+ (Apple Silicon/Intel) · Linux (Ubuntu/Debian/Fedora/Arch)' },
        { label: 'Graphics & Runtime', value: 'Direct3D 11 / Metal / OpenGL (WebGL2) GPU · WebView2 / WKWebView / WebKit2GTK' },
        { label: 'Memory (RAM)', value: '4 GB minimum (8 GB+ recommended when running Local Ollama LLM)' },
        { label: 'iGPU Tuning', value: 'Enable iGPU Mode + 67% background scale on Intel UHD/Iris for locked 60 FPS + HD Text' }
      ],
      shortcutsTitle: 'Live Performance Hotkeys',
      shortcuts: [
        { key: 'F11', action: 'Toggle borderless fullscreen on Stage popup (works from both Control & Stage)' },
        { key: 'Esc', action: 'Exit Stage fullscreen · Clear active Hype triggers · Close dialogs' },
        { key: 'Space', action: 'Toggle Main Text / Logo overlay visibility' },
        { key: 'B / Shift+B', action: 'Instant Master Blackout / Smooth Blackout Fade' },
        { key: '1 – 6', action: 'Switch between the 6 Stage Moods (Zen, Cyberpunk, Action, Euphoric, Dark, Retro)' },
        { key: 'Q – L', action: 'Trigger all 13 Crowd Hype effects (One-shot, Hold, Toggle)' },
        { key: 'P / Shift+P', action: 'Cycle Color Palette forward / backward' },
        { key: 'X / \\ / T', action: 'Cycle Post-FX (X) · Cycle Text Effect (\\) · Toggle Text Beat Sync (T)' },
        { key: '[ / ]', action: 'Switch previous / next Text/Logo Preset' },
        { key: 'Alt + 1..5', action: 'Switch between the 5 Control tabs (Scenes, Text/Logo, Hype, AI, System)' }
      ],
      stageTip:
        'Multi-monitor tip: Click "Open Stage" -> drag the title bar (or drag anywhere on the video canvas) onto your projector/secondary monitor -> press F11 or double-click for borderless fullscreen.',
      copyrightTitle: 'Copyright & Authorship',
      copyrightBody:
        'KAGURA VJ is designed, engineered, and authored by Trần Bình (© 2026 Trần Bình). All rights in the source code, interface design, visual shaders, and accompanying documentation are reserved. Commercial redistribution or misattribution without written permission is prohibited.',
      disclaimerTitle: 'Legal Disclaimer',
      disclaimers: [
        {
          title: '1. Photosensitivity & Strobe Warning',
          body: 'This software generates fast-moving visuals, high-contrast patterns, and flashing lights that may cause discomfort or trigger photosensitive seizures. Operators should always keep Safe Strobe (≤ 3 Hz) enabled and warn audiences at public venues.'
        },
        {
          title: '2. Live Performance As-Is Warranty Disclaimer',
          body: 'This software is provided "AS IS" without warranty of any kind. Author Trần Bình assumes no liability for hardware faults, GPU driver resets, audio/display cabling interruptions, or indirect damages during live events. Always perform a pre-show check.'
        },
        {
          title: '3. User Content Rights & AI Co-Pilot Advisory',
          body: 'Users are solely responsible for copyright and licensing compliance of all logos, artist names, text, visuals, and audio sources used. AI Co-Pilot recommendations (Embedded Neural / Acoustic / Ollama) are creative assistance only.'
        },
        {
          title: '4. Offline-First Privacy',
          body: 'KAGURA VJ processes audio, visuals, and AI locally on your machine. It collects zero telemetry and never transmits audio or user settings to external servers.'
        }
      ],
      closeBtn: 'Understood · Close'
    }
  }
};
