// ScholarOwl Popup Script

// DOM Elements
// Tabs
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanes = document.querySelectorAll('.tab-pane');

// Common elements
const statusMessage = document.getElementById('status-message');
const paperPlaceholder = document.getElementById('paper-placeholder');
const paperDetails = document.getElementById('paper-details');
const paperTitle = document.getElementById('paper-title');
const paperAuthors = document.getElementById('paper-authors');
const paperVenue = document.getElementById('paper-venue');
const paperCitations = document.getElementById('paper-citations');

// Summarize tab
const generateSummaryBtn = document.getElementById('generate-summary-btn');
const summaryLoading = document.getElementById('summary-loading');
const summaryContent = document.getElementById('summary-content');
const summaryText = document.getElementById('summary-text');
const keyPointsList = document.getElementById('key-points-list');
const copySummaryBtn = document.getElementById('copy-summary-btn');
const saveSummaryBtn = document.getElementById('save-summary-btn');

// Citation tab
const citationStyle = document.getElementById('citation-style');
const generateCitationBtn = document.getElementById('generate-citation-btn');
const citationLoading = document.getElementById('citation-loading');
const citationContent = document.getElementById('citation-content');
const citationText = document.getElementById('citation-text');
const copyCitationBtn = document.getElementById('copy-citation-btn');
const insertCitationBtn = document.getElementById('insert-citation-btn');

// Assistant tab
const questionInput = document.getElementById('question-input');
const askQuestionBtn = document.getElementById('ask-question-btn');
const assistantLoading = document.getElementById('assistant-loading');
const answerContainer = document.getElementById('answer-container');
const answerText = document.getElementById('answer-text');



// Settings tab
const apiKeyInput = document.getElementById('api-key-input');
const saveApiKeyBtn = document.getElementById('save-api-key-btn');
const clearApiKeyBtn = document.getElementById('clear-api-key-btn');
const apiStatus = document.getElementById('api-status');
const devModeToggle = document.getElementById('dev-mode-toggle');

const API_BASE_URL = 'https://e25c59d6-2ffa-4b09-b4c1-4e5cd920424a-00-jjath4ln0818.worf.replit.dev/api';

// Global variables
let currentPaper = null;
let currentSummary = null;
let currentCitation = null;

// Initialize popup
document.addEventListener('DOMContentLoaded', initPopup);

// Tab switching
tabButtons.forEach(button => {
  button.addEventListener('click', () => {
    // Deactivate all tabs
    tabButtons.forEach(btn => btn.classList.remove('active'));
    tabPanes.forEach(pane => pane.classList.remove('active'));
    
    // Activate clicked tab
    button.classList.add('active');
    const tabId = button.getAttribute('data-tab') + '-tab';
    document.getElementById(tabId).classList.add('active');
  });
});

// Initialize popup
async function initPopup() {
  console.log('ScholarOwl popup: Initializing');
  
  // Setup event listeners first
  setupEventListeners();
  
  // Load API key status
  await loadApiKeyStatus();
  
  // Load dev mode status
  await loadDevModeStatus();
  
  try {
    // Check if we're on a supported page
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = new URL(tab.url);
    

    
    // Check if we have stored paper info from a previous click
    chrome.storage.local.get(['currentPaper'], async (result) => {
      if (result.currentPaper) {
        console.log('ScholarOwl popup: Found stored paper info');
        // Use stored paper info if available
        updatePaperInfo(result.currentPaper);
      } else {
        console.log('ScholarOwl popup: No stored paper info found');
        showPlaceholder("Please click the ScholarOwl buttom next to a paper");
      }
    });
  } catch (error) {
    console.error('ScholarOwl popup: Error initializing', error);
    showPlaceholder("Error initializing ScholarOwl. Please try again.");
  }
}

// Show the placeholder with an optional custom message
function showPlaceholder(message) {
  if (message) {
    paperPlaceholder.textContent = message;
  }
  paperPlaceholder.classList.remove('hidden');
  paperDetails.classList.add('hidden');
  
  // Disable action buttons
  generateSummaryBtn.disabled = true;
  generateCitationBtn.disabled = true;
  askQuestionBtn.disabled = true;
}

// Update paper info in the UI
function updatePaperInfo(paper) {
  currentPaper = paper;
  
  // Update paper details
  paperTitle.textContent = paper.title;

  if (paper.source === 'google-search') {
    paperAuthors.textContent = `URL: ${paper.url}`;
    paperVenue.textContent = `Description: ${paper.abstract}`;
    paperCitations.textContent = ''; // Hide citations for Google Search
  } else {
    paperAuthors.textContent = `${paper.authors} - ${paper.year}`;
    paperVenue.textContent = paper.venue || 'Unknown Venue';
    paperCitations.textContent = `${paper.citationCount || 0} Citations`;
  }
  
  // Show paper details, hide placeholder
  paperPlaceholder.classList.add('hidden');
  paperDetails.classList.remove('hidden');
  
  // Enable buttons
  generateSummaryBtn.disabled = false;
  generateCitationBtn.disabled = false;
  askQuestionBtn.disabled = false;
}

// Setup event listeners
function setupEventListeners() {
  // Summary tab
  generateSummaryBtn.addEventListener('click', handleGenerateSummary);
  copySummaryBtn.addEventListener('click', handleCopySummary);
  saveSummaryBtn.addEventListener('click', handleSaveSummary);
  
  // Citation tab
  citationStyle.addEventListener('change', handleCitationStyleChange);
  generateCitationBtn.addEventListener('click', handleGenerateCitation);
  copyCitationBtn.addEventListener('click', handleCopyCitation);
  insertCitationBtn.addEventListener('click', handleInsertCitation);
  
  // Assistant tab
  askQuestionBtn.addEventListener('click', handleAskQuestion);
  

  
  // Settings tab
  saveApiKeyBtn.addEventListener('click', handleSaveApiKey);
  clearApiKeyBtn.addEventListener('click', handleClearApiKey);
  devModeToggle.addEventListener('change', handleDevModeToggle);
}

// Handle generate summary button click  (popup.js)
async function handleGenerateSummary() {
  /* 0. Guard */
  if (!currentPaper) {
    showStatus('No paper selected', 'error');
    return;
  }

  /* 1. UI: spinner ON  */
  summaryLoading.classList.remove('hidden');
  summaryContent.classList.add('hidden');
  generateSummaryBtn.disabled = true;

  try {
    // 2. Compose text to be summarized
    let finalText = currentPaper.text || '';

    // -------- 2-A  Fix PDF URL (get original-url) --------------
    let pdfUrl = currentPaper.pdfUrl || '';

    if (!pdfUrl || pdfUrl.startsWith('chrome-extension://')) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const resp  = await chrome.tabs.sendMessage(tab.id, { action: '__get_pdf_real_url__' });
      if (resp?.url && typeof resp.url === 'string') pdfUrl = resp.url;
    }

    // -------- 2-B  Extract PDF text if URL is available --------
    if (pdfUrl && typeof pdfUrl === 'string' && pdfUrl.startsWith('http')) {
      let pdfResponse = await chrome.runtime.sendMessage({
        action: 'extractPdfText',
        pdfUrl
      });

      if (!pdfResponse.text) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const { b64, error } = await chrome.tabs.sendMessage(tab.id, {
          action: 'fetchPdfBase64',
          url   : pdfUrl
        });

        if (!error && b64) {
          const filename = (pdfUrl && typeof pdfUrl === 'string') ? pdfUrl.split('/').pop() : 'document.pdf';
          pdfResponse = await fetch(`${API_BASE_URL}/extract_pdf_text`, {
            method : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body   : JSON.stringify({ filename, b64 })
          }).then(r => r.json());
        } else {
          pdfResponse = { error: error || 'Browser download failed' };
        }
      }

      /* ---------------- final decision: only one place shows error ---- */
      if (pdfResponse.text) {
        finalText += '\n\n[PDF Extracted]\n' + pdfResponse.text;
      } 
    }

    // 3. Ask background to summarize
    const result = await chrome.runtime.sendMessage({
      action: 'summarizePaper',
      data  : {
        id : `${currentPaper.id || 'temp'}-${Date.now()}`,
        text  : finalText,
        pdfUrl
      }
    });

    if (result?.error) throw new Error(result.error);

    /* 4. Render summary */
    currentSummary = result;
    updateSummaryUI(result);

  } catch (err) {
    showStatus('Error: ' + err.message, 'error');
  } finally {
    /* 5. Restore UI */
    summaryLoading.classList.add('hidden');
    summaryContent.classList.remove('hidden');
    generateSummaryBtn.disabled = false;
  }
}

/* helper: hide any status bar immediately */
function hideStatus() {
  const el = document.getElementById('status-message');
  if (el) el.style.display = 'none';
}



// Update summary UI
function updateSummaryUI(summary) {
  // Update summary text
  summaryText.textContent = summary.shortSummary || summary.detailedSummary || 'No summary available';
  
  // Update key points
  keyPointsList.innerHTML = '';
  if (summary.keyPoints && summary.keyPoints.length > 0) {
    summary.keyPoints.forEach(point => {
      const li = document.createElement('li');
      li.textContent = point.text;
      keyPointsList.appendChild(li);
    });
  } else {
    const li = document.createElement('li');
    li.textContent = 'No key points available';
    keyPointsList.appendChild(li);
    
  }
}

// Handle copy summary button click
function handleCopySummary() {
  if (!currentSummary) return;
  
  let textToCopy = currentSummary.detailedSummary || currentSummary.shortSummary || '';
  
  if (currentSummary.keyPoints && currentSummary.keyPoints.length > 0) {
    textToCopy += '\n\nKey Points:\n';
    currentSummary.keyPoints.forEach((point, index) => {
      textToCopy += `${index + 1}. ${point.text}\n`;
    });
  }
  
  navigator.clipboard.writeText(textToCopy)
    .then(() => showStatus('Summary copied to clipboard', 'success'))
    .catch(err => showStatus('Failed to copy summary', 'error'));
}

// Handle save summary button click
function handleSaveSummary() {
  if (!currentSummary) return;
  
  chrome.storage.local.get(['savedSummaries'], result => {
    const savedSummaries = result.savedSummaries || [];
    
    // Check if already saved
    const existingIndex = savedSummaries.findIndex(s => s.paperId === currentSummary.paperId);
    
    if (existingIndex >= 0) {
      // Update existing
      savedSummaries[existingIndex] = currentSummary;
    } else {
      // Add new
      savedSummaries.push(currentSummary);
    }
    
    // Save to storage
    chrome.storage.local.set({ savedSummaries }, () => {
      showStatus('Summary saved', 'success');
    });
  });
}

// Handle citation style change
function handleCitationStyleChange() {
  console.log('Citation style changed to:', citationStyle.value); 
  if (currentCitation) {
    console.log('Current citation formats available:', Object.keys(currentCitation));
    updateCitationText(currentCitation);
  }
}

// Handle generate citation button click
async function handleGenerateCitation() {
  if (!currentPaper) {
    showStatus('No paper selected', 'error');
    return;
  }
  
  try {
    // Show loading state
    citationLoading.classList.remove('hidden');
    citationContent.classList.add('hidden');
    generateCitationBtn.disabled = true;
    currentPaper.style = citationStyle.value;

    // Send to background script to generate citation
    const result = await chrome.runtime.sendMessage({
      action: 'generateCitation',
      data: currentPaper
    });
    
    if (result.error) {
      throw new Error(result.error);
    }
    
    // Update UI with citation
    currentCitation = result;
    updateCitationText(result);
    
    // Hide loading state, show citation
    citationLoading.classList.add('hidden');
    citationContent.classList.remove('hidden');
    generateCitationBtn.disabled = false;
    
  } catch (error) {
    // Handle error
    citationLoading.classList.add('hidden');
    generateCitationBtn.disabled = false;
    showStatus(`Error: ${error.message}`, 'error');
  }
}

// Update citation text based on selected style
function updateCitationText(citation) {
  const citationText = document.getElementById('citation-text');
  const styleSelect = document.getElementById('citation-style');
  if (!citation || typeof citation !== 'object') {
    citationText.textContent = 'Error: Invalid citation data';
    return;
  }

  // Store selected style to chrome.storage
  const style = styleSelect.value;
  chrome.storage.local.set({ citationStyle: style }, () => {
    console.log('[ScholarOwl] Stored selected citation style:', style);
  });

  // Debug logs
  console.log('Available citation styles:', Object.keys(citation));
  console.log('Selected style:', style);
  console.log('Citation for selected style:', citation[style]);

  // Set citation text or show fallback message
  if (citation[style]) {
    citationText.textContent = citation[style];
  } else {
    console.error(`Citation format '${style}' not found in:`, citation);
    citationText.textContent = `Citation not available in ${style.toUpperCase()} format`;

    // Try to fall back to another available format
    const availableFormat = ['apa', 'mla', 'chicago', 'ieee'].find(fmt => citation[fmt]);
    if (availableFormat) {
      citationText.textContent += `\n\nShowing ${availableFormat.toUpperCase()} format instead:\n${citation[availableFormat]}`;
    }
  }
}

// Handle copy citation button click
function handleCopyCitation() {
  if (!currentCitation) return;
  
  const style = citationStyle.value;
  const textToCopy = currentCitation[style] || '';
  
  navigator.clipboard.writeText(textToCopy)
    .then(() => showStatus('Citation copied to clipboard', 'success'))
    .catch(err => showStatus('Failed to copy citation', 'error'));
}

// Handle insert citation button click
async function handleInsertCitation() {
  if (!currentCitation) return;
  
  const style = citationStyle.value;
  const citation = currentCitation[style] || '';
  
  // Get the current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  
  // Check if we're on Google Docs
  const url = new URL(tab.url);
  if (url.hostname !== 'docs.google.com') {
    showStatus('Insert only works on Google Docs', 'error');
    return;
  }
  
  // Send message to content script to insert citation
  chrome.tabs.sendMessage(tab.id, { 
    action: 'insertCitation', 
    citation: citation 
  }, response => {
    if (response && response.success) {
      showStatus('Citation inserted', 'success');
    } else {
      showStatus('Failed to insert citation', 'error');
    }
  });
}

// Handle ask question button click
async function handleAskQuestion() {
  const question = questionInput.value.trim();
  
  if (!question) {
    showStatus('Please enter a question', 'error');
    return;
  }
  
  if (!currentPaper) {
    showStatus('No paper selected', 'error');
    return;
  }
  
  try {
    // Show loading state
    assistantLoading.classList.remove('hidden');
    answerContainer.classList.add('hidden');
    askQuestionBtn.disabled = true;
    
    // Get the current tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    // Request paper text from content script
    console.log('ScholarOwl popup: Requesting paper text from content script');
    const response = await chrome.tabs.sendMessage(tab.id, { action: 'getPaperText' });
    console.log('ScholarOwl popup: Received response from content script:', response);
    let context = (response && response.text) ? response.text.trim() : '';
    console.log('ScholarOwl popup: Initial context length:', context.length);

    if (currentPaper.pdfUrl && typeof currentPaper.pdfUrl === 'string' && currentPaper.pdfUrl.startsWith('http')) {                                             
      const pdfResp = await chrome.runtime.sendMessage({                 
        action: 'extractPdfText',                      
        pdfUrl: currentPaper.pdfUrl                         
      });                                                  
      if (pdfResp && pdfResp.text) { 
        context += '\n\n' + pdfResp.text;  
      }    
    }
    
    if (!context || context.length < 10) { 
      // If no context from page, use the paper info we have
      if (currentPaper) {
        context = (currentPaper.abstract || currentPaper.text || currentPaper.title || 'This webpage').trim();
        console.log('ScholarOwl popup: Using fallback context from currentPaper, length:', context.length);
        
        // If still very short, add more context
        if (context.length < 20 && currentPaper.title) {
          context = `Title: ${currentPaper.title}\nURL: ${currentPaper.url || ''}\nContent: ${context}`;
        }
      } else {
        throw new Error('Could not extract paper text'); 
      }
    }   
    
    // Send to background script to ask question
    const result = await chrome.runtime.sendMessage({
      action: 'askQuestion',
      data: {
        question,
        context
      }
    });
    
    if (result.error) {
      throw new Error(result.error);
    }
    // Update UI with answer
    answerText.innerText = result || 'No answer available';
    
    // Hide loading state, show answer
    assistantLoading.classList.add('hidden');
    answerContainer.classList.remove('hidden');
    askQuestionBtn.disabled = false;
    
  } catch (error) {
    // Handle error
    assistantLoading.classList.add('hidden');
    askQuestionBtn.disabled = false;
    showStatus(`Error: ${error.message}`, 'error');
  }
}

// Show status message
function showStatus(message, type = 'info') {
  statusMessage.textContent = message;
  statusMessage.style.display = 'block';
  
  // Set color based on message type
  if (type === 'error') {
    statusMessage.style.backgroundColor = 'var(--error)';
  } else if (type === 'success') {
    statusMessage.style.backgroundColor = 'var(--success)';
  } else {
    statusMessage.style.backgroundColor = 'var(--primary)';
  }
  
  // Auto hide after 3 seconds
  setTimeout(() => {
    statusMessage.style.display = 'none';
  }, 3000);
}

// Load and display API key status
async function loadApiKeyStatus() {
  try {
    const result = await chrome.storage.local.get(['userApiKey']);
    if (result.userApiKey) {
      apiKeyInput.value = '••••••••••••••••••••';
      apiStatus.textContent = 'Using your custom API key';
      apiStatus.className = 'api-status success';
    } else {
      apiKeyInput.value = '';
      apiStatus.textContent = 'Using default API key (limited usage)';
      apiStatus.className = 'api-status default';
    }
  } catch (error) {
    console.error('Error loading API key status:', error);
    apiStatus.textContent = 'Error loading API key status';
    apiStatus.className = 'api-status error';
  }
}

// Handle save API key button click
async function handleSaveApiKey() {
  const apiKey = apiKeyInput.value.trim();
  
  if (!apiKey) {
    showStatus('Please enter an API key', 'error');
    return;
  }
  
  if (apiKey === '••••••••••••••••••••') {
    showStatus('API key is already configured', 'info');
    return;
  }
  
  // Basic validation for Gemini API key format
  if (!apiKey.startsWith('AIza') || apiKey.length < 30) {
    showStatus('Invalid API key format. Gemini API keys start with "AIza"', 'error');
    return;
  }
  
  try {
    await chrome.storage.local.set({ userApiKey: apiKey });
    showStatus('API key saved successfully', 'success');
    await loadApiKeyStatus();
  } catch (error) {
    console.error('Error saving API key:', error);
    showStatus('Error saving API key', 'error');
  }
}

// Handle clear API key button click
async function handleClearApiKey() {
  try {
    await chrome.storage.local.remove(['userApiKey']);
    showStatus('API key cleared - now using default key', 'success');
    await loadApiKeyStatus();
  } catch (error) {
    console.error('Error clearing API key:', error);
    showStatus('Error clearing API key', 'error');
  }
}















// Dev mode functionality
async function loadDevModeStatus() {
  try {
    const result = await chrome.storage.local.get(['devMode']);
    devModeToggle.checked = result.devMode || false;
  } catch (error) {
    console.error('Error loading dev mode status:', error);
  }
}

async function handleDevModeToggle() {
  try {
    const devMode = devModeToggle.checked;
    await chrome.storage.local.set({ devMode });
    
    if (devMode) {
      console.log('ScholarOwl: Dev mode enabled - verbose logging activated');
      showStatus('Dev mode enabled', 'success');
    } else {
      console.log('ScholarOwl: Dev mode disabled');
      showStatus('Dev mode disabled', 'success');
    }
  } catch (error) {
    console.error('Error saving dev mode setting:', error);
    showStatus('Error saving dev mode setting', 'error');
  }
}

// Enhanced logging function
function devLog(message, ...args) {
  chrome.storage.local.get(['devMode'], (result) => {
    if (result.devMode) {
      console.log(`[ScholarOwl Dev] ${message}`, ...args);
    }
  });
}