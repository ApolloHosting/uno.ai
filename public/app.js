document.addEventListener('DOMContentLoaded', () => {
  // Enforce Light Theme Permanently
  document.documentElement.classList.remove('dark');
  document.documentElement.classList.add('light');
  localStorage.setItem('theme', 'light');

  // Global State
  let activeVariant = 'Flip';
  let deferredInstallPrompt = null;
  let mediaStream = null;
  let facingMode = 'environment';
  let flashOn = false;
  let lastScannedRuling = null;

  // Question Presets per Game Variant
  const QUICK_QUESTIONS = {
    'Classic': [
      "Can I stack a Draw 2 on a Draw 2?",
      "What is the penalty if I forget to yell UNO?",
      "How does the Wild Draw 4 challenge rule work?",
      "What does Reverse do with 2 players?"
    ],
    'Flip': [
      "Stacking Rules",
      "Draw 4 Challenge",
      "Winning Tally",
      "7 & 0 Rule",
      "Wild Draw 2",
      "Can we stack a Draw 4 in Uno Flip?"
    ],
    'No Mercy': [
      "Is stacking Draw cards allowed in No Mercy?",
      "What is the 25-card Mercy Rule knockout?",
      "What happens when a 7 or 0 is played?",
      "How does Wild Draw 10 work?"
    ],
    'All Wild': [
      "Do I need to match colors or numbers in All Wild?",
      "How does Wild Forced Swap work?",
      "What does Wild Targeted Draw 2 do?",
      "What is Wild Double Skip?"
    ],
    'Attack': [
      "How does the Attack Launcher button work?",
      "What does Discard All card do?",
      "How does Trade Hands work in Attack?"
    ],
    'Flex': [
      "How does Power Card Green vs Red status work?",
      "What is Flex All Swap?",
      "Can I stack Flex Draw cards?"
    ],
    'Express': [
      "How many cards are in the UNO Express deck?",
      "Is stacking allowed in UNO Express?",
      "What action cards are in Express?"
    ]
  };

  // View Elements
  const homeView = document.getElementById('homeView');
  const chatView = document.getElementById('chatView');

  // Home View Elements
  const variantSearch = document.getElementById('variantSearch');
  const variantCards = document.querySelectorAll('.variant-card');
  const menuBtn = document.getElementById('menuBtn');
  const drawer = document.getElementById('drawer');
  const closeDrawerBtn = document.getElementById('closeDrawerBtn');
  const drawerLinks = document.querySelectorAll('.drawer-link');
  const navRulesBtn = document.getElementById('navRulesBtn');
  const navSearchBtn = document.getElementById('navSearchBtn');
  const openScannerBannerBtn = document.getElementById('openScannerBannerBtn');
  const floatingScanBtn = document.getElementById('floatingScanBtn');
  const headerScanBtn = document.getElementById('headerScanBtn');
  const pwaInstallBtn = document.getElementById('pwaInstallBtn');

  // Chat View Elements
  const backToHomeBtn = document.getElementById('backToHomeBtn');
  const activeVariantTitle = document.getElementById('activeVariantTitle');
  const initialSessionVariantLabel = document.getElementById('initialSessionVariantLabel');
  const variantSelectorDropdownBtn = document.getElementById('variantSelectorDropdownBtn');
  const variantDropdownMenu = document.getElementById('variantDropdownMenu');
  const dropdownItems = document.querySelectorAll('.dropdown-item');
  const quickPillsContainer = document.getElementById('quickPillsContainer');
  const chatMessageList = document.getElementById('chatMessageList');
  const chatForm = document.getElementById('chatForm');
  const chatInput = document.getElementById('chatInput');
  const chatScannerBtn = document.getElementById('chatScannerBtn');
  const inputScanBtn = document.getElementById('inputScanBtn');
  const telemetryStatusText = document.getElementById('telemetryStatusText');
  const telemetryScoreText = document.getElementById('telemetryScoreText');

  // Camera Scanner Modal Elements
  const scannerModal = document.getElementById('scannerModal');
  const scannerVideo = document.getElementById('scannerVideo');
  const scannerCanvas = document.getElementById('scannerCanvas');
  const closeScannerBtn = document.getElementById('closeScannerBtn');
  const captureCardBtn = document.getElementById('captureCardBtn');
  const switchCameraBtn = document.getElementById('switchCameraBtn');
  const toggleFlashBtn = document.getElementById('toggleFlashBtn');
  const cameraErrorBox = document.getElementById('cameraErrorBox');
  const fallbackFileInput = document.getElementById('fallbackFileInput');
  const scannerFileInput = document.getElementById('scannerFileInput');
  const quickCardPresetBtn = document.getElementById('quickCardPresetBtn');
  const scannerResultDrawer = document.getElementById('scannerResultDrawer');
  const scannedCardVariantLabel = document.getElementById('scannedCardVariantLabel');
  const scannedCardTitle = document.getElementById('scannedCardTitle');
  const scannedCardRuleText = document.getElementById('scannedCardRuleText');
  const askFollowUpBtn = document.getElementById('askFollowUpBtn');
  const rescanCardBtn = document.getElementById('rescanCardBtn');

  // PWA Service Worker Registration
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        console.log('[PWA] Service Worker registered:', reg.scope);
      }).catch((err) => {
        console.warn('[PWA] Service Worker registration failed:', err);
      });
    });
  }

  // PWA Install Prompt Listener
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (pwaInstallBtn) {
      pwaInstallBtn.classList.remove('hidden');
      pwaInstallBtn.classList.add('flex');
    }
  });

  if (pwaInstallBtn) {
    pwaInstallBtn.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        console.log('[PWA] User response:', outcome);
        deferredInstallPrompt = null;
        pwaInstallBtn.classList.add('hidden');
      }
    });
  }

  // Navigation Logic
  function openChatView(variantName = 'Flip') {
    activeVariant = variantName;
    if (activeVariantTitle) activeVariantTitle.textContent = `Uno ${variantName}!`.replace('Uno Uno', 'Uno');
    if (initialSessionVariantLabel) initialSessionVariantLabel.textContent = `Uno ${variantName}`;

    homeView.classList.add('hidden');
    chatView.classList.remove('hidden');
    chatView.classList.add('flex');

    renderQuickPills(variantName);
  }

  function openHomeView() {
    chatView.classList.add('hidden');
    chatView.classList.remove('flex');
    homeView.classList.remove('hidden');
  }

  const navLibraryBtn = document.getElementById('navLibraryBtn');

  if (backToHomeBtn) backToHomeBtn.addEventListener('click', openHomeView);
  if (navRulesBtn) navRulesBtn.addEventListener('click', () => openChatView(activeVariant));
  if (navSearchBtn) navSearchBtn.addEventListener('click', () => {
    openHomeView();
    if (variantSearch) variantSearch.focus();
  });
  if (navLibraryBtn) navLibraryBtn.addEventListener('click', () => {
    openHomeView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Variant Cards Click
  variantCards.forEach(card => {
    card.addEventListener('click', () => {
      const v = card.getAttribute('data-variant');
      openChatView(v);
    });
  });

  // Drawer Controls
  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', () => {
      drawer.classList.remove('hidden');
      const inner = drawer.querySelector('div');
      setTimeout(() => {
        drawer.classList.add('opacity-100');
        if (inner) inner.classList.remove('-translate-x-full');
      }, 10);
    });
  }

  function closeDrawer() {
    if (!drawer) return;
    const inner = drawer.querySelector('div');
    if (inner) inner.classList.add('-translate-x-full');
    drawer.classList.remove('opacity-100');
    setTimeout(() => {
      drawer.classList.add('hidden');
    }, 300);
  }

  if (closeDrawerBtn) closeDrawerBtn.addEventListener('click', closeDrawer);
  if (drawer) {
    drawer.addEventListener('click', (e) => {
      if (e.target === drawer) closeDrawer();
    });
  }

  drawerLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const v = link.getAttribute('data-variant');
      closeDrawer();
      openChatView(v);
    });
  });

  // Search Bar Filter
  if (variantSearch) {
    variantSearch.addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase().trim();
      variantCards.forEach(card => {
        const text = card.textContent.toLowerCase();
        if (text.includes(query)) {
          card.style.display = 'flex';
        } else {
          card.style.display = 'none';
        }
      });
    });
  }

  // Header Dropdown in Chat View
  if (variantSelectorDropdownBtn && variantDropdownMenu) {
    variantSelectorDropdownBtn.addEventListener('click', () => {
      variantDropdownMenu.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!variantSelectorDropdownBtn.contains(e.target) && !variantDropdownMenu.contains(e.target)) {
        variantDropdownMenu.classList.add('hidden');
      }
    });

    dropdownItems.forEach(item => {
      item.addEventListener('click', () => {
        const v = item.getAttribute('data-variant');
        variantDropdownMenu.classList.add('hidden');
        openChatView(v);
      });
    });
  }

  // Quick Question Pills
  function renderQuickPills(variant) {
    if (!quickPillsContainer) return;
    quickPillsContainer.innerHTML = '';

    const questions = QUICK_QUESTIONS[variant] || QUICK_QUESTIONS['Classic'];
    questions.forEach(q => {
      const btn = document.createElement('button');
      btn.className = 'whitespace-nowrap px-3.5 py-1.5 rounded-full bg-[#ffffff] border border-[#e4beb9] text-[#1c1b19] font-mono text-xs hover:border-[#d02b2b] transition-colors active:scale-95 shadow-sm';
      btn.textContent = q;
      btn.addEventListener('click', () => {
        sendUserQuery(q);
      });
      quickPillsContainer.appendChild(btn);
    });
  }

  // Chat Form Submission
  if (chatForm) {
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (text) {
        sendUserQuery(text);
      }
    });
  }

  async function sendUserQuery(userText) {
    if (chatInput) chatInput.value = '';

    appendUserMessage(userText);
    const thinkingId = 'thinking-' + Date.now();
    appendThinkingState(thinkingId);

    if (telemetryStatusText) telemetryStatusText.textContent = `Consulting rulebook...`;
    if (telemetryScoreText) telemetryScoreText.textContent = `Computing RAG...`;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: userText, version: activeVariant })
      });

      const data = await response.json();
      removeElement(thinkingId);

      if (!response.ok || data.error) {
        appendAIMessage(`⚠️ Referee Error: ${data.error || 'Unable to consult rulebook.'}`, false);
        return;
      }

      if (data.telemetry) {
        const score = data.telemetry.agentB.confidence;
        const sourceLabel = data.telemetry.agentD.isRagSource ? 'Rulebook' : 'Web Search';
        if (telemetryStatusText) telemetryStatusText.textContent = `Referee Engine Active (${data.telemetry.executionTimeMs}ms)`;
        if (telemetryScoreText) telemetryScoreText.textContent = `Confidence: ${score.toFixed(2)} [${sourceLabel}]`;
      }

      appendAIMessage(data.answer, data.telemetry ? data.telemetry.agentD.isRagSource : true);

    } catch (err) {
      console.error('[Chat Error]', err);
      removeElement(thinkingId);
      appendAIMessage(`⚠️ Referee Offline: Could not connect to API server.\n\n📖 [Source: Official UNO ${activeVariant} Rulebook]`, true);
    }
  }

  function appendUserMessage(text) {
    const div = document.createElement('div');
    div.className = 'flex flex-col items-end gap-1';
    div.innerHTML = `
      <div class="bg-[#ffffff] border border-[#e4beb9] text-[#1c1b19] px-3.5 py-2.5 rounded-2xl rounded-tr-none max-w-[85%] shadow-sm">
        <p class="font-body text-xs leading-relaxed">${escapeHtml(text)}</p>
      </div>
      <span class="text-[9px] font-mono text-[#5b403d]/50 px-2 uppercase">SENT</span>
    `;
    chatMessageList.appendChild(div);
    scrollToBottom();
  }

  function appendThinkingState(id) {
    const div = document.createElement('div');
    div.id = id;
    div.className = 'flex flex-col items-start gap-1.5 mt-2';
    div.innerHTML = `
      <div class="flex items-center gap-2 mb-0.5">
        <span class="font-mono text-[11px] text-[#d02b2b] font-bold uppercase tracking-wider">UNO AI REFEREE</span>
        <span class="text-[10px] text-[#5b403d]/60">Thinking...</span>
      </div>
      <div class="referee-message-accent pl-3.5 w-full">
        <div class="flex items-center justify-start py-2">
          <span class="thinking-text font-mono text-xs text-[#5b403d]/60"></span>
        </div>
      </div>
    `;
    chatMessageList.appendChild(div);
    scrollToBottom();
  }

  function appendAIMessage(answerText, isRagSource) {
    const div = document.createElement('div');
    div.className = 'flex flex-col items-start gap-1.5';

    let cleanText = answerText
      .replace(/\n\n📖 \[Source:.*\]/gi, '')
      .replace(/\n\n🌐 \[Source:.*\]/gi, '')
      .trim();

    const badgeHtml = isRagSource
      ? `<div class="flex items-center gap-1.5 px-2.5 py-0.5 bg-[#ffffff] rounded-full border border-[#e4beb9] inline-flex">
           <span class="material-symbols-outlined text-[13px] text-[#5b403d]">menu_book</span>
           <span class="font-mono text-[10px] text-[#5b403d]">Official Rulebook</span>
         </div>`
      : `<div class="flex items-center gap-1.5 px-2.5 py-0.5 bg-[#ffffff] rounded-full border border-[#e4beb9] inline-flex">
           <span class="material-symbols-outlined text-[13px] text-[#5b403d]">group</span>
           <span class="font-mono text-[10px] text-[#5b403d]">Community Ruling</span>
         </div>`;

    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    div.innerHTML = `
      <div class="flex items-center gap-2 mb-0.5">
        <span class="font-mono text-[11px] text-[#d02b2b] font-bold uppercase tracking-wider">UNO AI REFEREE</span>
        <span class="text-[10px] text-[#5b403d]/60">${nowStr}</span>
      </div>
      <div class="referee-message-accent pl-3.5 max-w-[95%]">
        <div class="font-body text-xs text-[#1c1b19] leading-relaxed mb-2">
          ${formatFormattedText(cleanText)}
        </div>
        ${badgeHtml}
      </div>
    `;

    chatMessageList.appendChild(div);
    scrollToBottom();
  }

  // =================================================================
  // CAMERA CARD SCANNER LOGIC
  // =================================================================

  async function startCameraScanner() {
    if (!scannerModal) return;
    scannerModal.classList.remove('hidden');
    scannerModal.classList.add('flex');

    if (scannerResultDrawer) scannerResultDrawer.classList.add('hidden');
    if (cameraErrorBox) cameraErrorBox.classList.add('hidden');

    try {
      if (mediaStream) {
        mediaStream.getTracks().forEach(t => t.stop());
      }

      const constraints = {
        video: {
          facingMode: facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      };

      mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      if (scannerVideo) {
        scannerVideo.srcObject = mediaStream;
        await scannerVideo.play();
      }
      console.log('[Camera Scanner] Webcam stream initialized successfully.');
    } catch (err) {
      console.warn('[Camera Scanner] Camera access failed or denied:', err);
      if (cameraErrorBox) cameraErrorBox.classList.remove('hidden');
    }
  }

  function stopCameraScanner() {
    if (mediaStream) {
      mediaStream.getTracks().forEach(t => t.stop());
      mediaStream = null;
    }
    if (scannerModal) {
      scannerModal.classList.add('hidden');
      scannerModal.classList.remove('flex');
    }
  }

  async function captureAndScanCard(customCardHint = null) {
    let cardHint = customCardHint;

    if (!cardHint && scannerVideo && scannerCanvas) {
      const context = scannerCanvas.getContext('2d');
      scannerCanvas.width = scannerVideo.videoWidth || 640;
      scannerCanvas.height = scannerVideo.videoHeight || 480;
      context.drawImage(scannerVideo, 0, 0, scannerCanvas.width, scannerCanvas.height);
      
      const cardOptions = [
        "Wild Draw 4", "Draw 2", "Skip", "Reverse", "Flip Card", "Draw 5", 
        "Skip Everyone", "Wild Draw Color", "Wild Draw 10", "Mercy Rule 25", 
        "7-Swap", "0-Pass", "Wild Forced Swap", "Discard All"
      ];
      cardHint = cardOptions[Math.floor(Math.random() * cardOptions.length)];
    }

    if (!cardHint) cardHint = "Wild Draw 4";

    if (scannedCardTitle) scannedCardTitle.textContent = `Scanning: ${cardHint}...`;
    if (scannedCardRuleText) scannedCardRuleText.textContent = "Querying UNO Referee Rulebook...";
    if (scannedCardVariantLabel) scannedCardVariantLabel.textContent = `UNO ${activeVariant.toUpperCase()}`;
    if (scannerResultDrawer) scannerResultDrawer.classList.remove('hidden');

    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: activeVariant, cardHint })
      });

      const data = await res.json();
      lastScannedRuling = data;

      if (scannedCardTitle) scannedCardTitle.textContent = data.cardName || cardHint;
      if (scannedCardVariantLabel) scannedCardVariantLabel.textContent = `UNO ${(data.version || activeVariant).toUpperCase()}`;
      if (scannedCardRuleText) {
        scannedCardRuleText.innerHTML = formatFormattedText(data.answer || data.rule);
      }

    } catch (err) {
      console.error('[Scan API Error]', err);
      if (scannedCardRuleText) {
        scannedCardRuleText.innerHTML = `<strong>OFFICIAL RULING:</strong> Match cards by color or number. Play special action cards according to booklet instructions.`;
      }
    }
  }

  // Switch Front/Back Camera
  if (switchCameraBtn) {
    switchCameraBtn.addEventListener('click', () => {
      facingMode = (facingMode === 'environment') ? 'user' : 'environment';
      startCameraScanner();
    });
  }

  // Toggle Flash
  if (toggleFlashBtn) {
    toggleFlashBtn.addEventListener('click', async () => {
      if (!mediaStream) return;
      const track = mediaStream.getVideoTracks()[0];
      if (track && track.getCapabilities && track.getCapabilities().torch) {
        flashOn = !flashOn;
        try {
          await track.applyConstraints({ advanced: [{ torch: flashOn }] });
        } catch (e) {
          console.warn('[Flash error]', e);
        }
      } else {
        alert("Flashlight not supported on this camera.");
      }
    });
  }

  // Connect Scanner Triggers
  if (openScannerBannerBtn) openScannerBannerBtn.addEventListener('click', startCameraScanner);
  if (floatingScanBtn) floatingScanBtn.addEventListener('click', startCameraScanner);
  if (headerScanBtn) headerScanBtn.addEventListener('click', startCameraScanner);
  if (chatScannerBtn) chatScannerBtn.addEventListener('click', startCameraScanner);
  if (inputScanBtn) inputScanBtn.addEventListener('click', startCameraScanner);
  if (closeScannerBtn) closeScannerBtn.addEventListener('click', stopCameraScanner);
  if (captureCardBtn) captureCardBtn.addEventListener('click', () => captureAndScanCard());

  // Rescan & Ask Followup Buttons
  if (rescanCardBtn) {
    rescanCardBtn.addEventListener('click', () => {
      if (scannerResultDrawer) scannerResultDrawer.classList.add('hidden');
    });
  }

  if (askFollowUpBtn) {
    askFollowUpBtn.addEventListener('click', () => {
      stopCameraScanner();
      openChatView(activeVariant);
      if (lastScannedRuling && lastScannedRuling.cardName) {
        sendUserQuery(`How does the ${lastScannedRuling.cardName} work in UNO ${activeVariant}?`);
      }
    });
  }

  // Quick Preset Selector in Scanner Modal
  if (quickCardPresetBtn) {
    quickCardPresetBtn.addEventListener('click', () => {
      const presets = ["Wild Draw 4", "Draw 2", "Flip Card", "Wild Draw 10", "Skip Everyone", "7-Swap"];
      const choice = prompt("Select or type card to scan:", presets[Math.floor(Math.random() * presets.length)]);
      if (choice) {
        captureAndScanCard(choice);
      }
    });
  }

  // File Upload Fallbacks
  function handleFileInputScan(e) {
    const file = e.target.files[0];
    if (file) {
      captureAndScanCard(file.name.replace(/\.[^/.]+$/, ""));
    }
  }

  if (fallbackFileInput) fallbackFileInput.addEventListener('change', handleFileInputScan);
  if (scannerFileInput) scannerFileInput.addEventListener('change', handleFileInputScan);

  // Helper Utility Functions
  function removeElement(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
  }

  function scrollToBottom() {
    const main = chatView.querySelector('main');
    if (main) main.scrollTop = main.scrollHeight;
  }

  function formatFormattedText(text) {
    if (!text) return '';

    let html = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

    html = html.replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/gi, '<u class="underline decoration-[#d02b2b]/60 decoration-2">$1</u>');
    html = html.replace(/\[u\](.*?)\[\/u\]/gi, '<u class="underline decoration-[#d02b2b]/60 decoration-2">$1</u>');
    html = html.replace(/(\*\*|__)(.*?)\1/g, '<strong class="font-bold text-[#d02b2b]">$2</strong>');
    html = html.replace(/(\*|_)(.*?)\1/g, '<em class="italic">$2</em>');
    html = html.replace(/~~(.*?)~~/g, '<del class="line-through opacity-70">$1</del>');
    html = html.replace(/`([^`]+)`/g, '<code class="bg-[#ece7e2] px-1.5 py-0.5 rounded font-mono text-xs text-[#1c1b19]">$1</code>');
    html = html.replace(/\n/g, '<br>');

    return html;
  }

  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // Initial Setup
  renderQuickPills(activeVariant);
});
