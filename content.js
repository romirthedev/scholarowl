// ScholarOwl Content Script

console.log('ScholarOwl: Content script loaded on', window.location.href);

// Main execution
(async function() {
  // Determine which page we're on
  const url = window.location.href;
  const host = window.location.hostname;
  
  console.log('ScholarOwl: Detected host:', host);
  
  if (host === 'scholar.google.com') {
    // Google Scholar
    console.log('ScholarOwl: Initializing for Google Scholar');
    handleGoogleScholar();
  } else if (host === 'docs.google.com') {
    // Google Docs
    console.log('ScholarOwl: Initializing for Google Docs');
    handleGoogleDocs();
  } else if (host === 'www.google.com' || host === 'google.com') {
    // Google Search
    console.log('ScholarOwl: Initializing for Google Search');
    handleGoogleSearch();
  } else {
    console.log('ScholarOwl: Unknown host, not initializing');
  }
  
  // Listen for messages from popup or background
  chrome.runtime.onMessage.addListener(handleMessages);
})();

// Handle messages from popup or background
function handleMessages(message, sender, sendResponse) {
  console.log('ScholarOwl content: Received message:', message.action);
  
  try {
    switch (message.action) {
      case 'getPaperInfo':
        // Extract paper info from the current page
        console.log('ScholarOwl content: Extracting paper info');
        const paperInfo = extractPaperInfo();
        console.log('ScholarOwl content: Paper info extracted:', paperInfo ? 'success' : 'not found');
        sendResponse({ paper: paperInfo });
        break;
        
      case 'getPaperText':
        // Extract the paper text from the current page
        console.log('ScholarOwl content: Extracting paper text for host:', window.location.hostname);
        const paperTextResult = extractPaperText();
        
        // Check if it's a promise (for Google Search pages)
        if (paperTextResult instanceof Promise) {
          paperTextResult.then(text => {
            console.log('ScholarOwl content: Paper text extracted (async), length:', text ? text.length : 0, 'text preview:', text ? text.substring(0, 100) + '...' : 'empty');
            sendResponse({ text: text });
          }).catch(error => {
            console.error('ScholarOwl content: Error extracting paper text:', error);
            sendResponse({ text: '', error: error.message });
          });
          return true; // Keep message channel open for async response
        } else {
          // Synchronous response
          console.log('ScholarOwl content: Paper text extracted (sync), length:', paperTextResult ? paperTextResult.length : 0, 'text preview:', paperTextResult ? paperTextResult.substring(0, 100) + '...' : 'empty');
          sendResponse({ text: paperTextResult });
        }
        break;
        
      case 'openDocsInterface':
        // Show the Google Docs specific interface
        console.log('ScholarOwl content: Opening Docs interface', message.tab || 'main');
        if (window.location.hostname === 'docs.google.com') {
          showGoogleDocsInterface(message.tab);
          sendResponse({ success: true });
        } else {
          console.error('ScholarOwl content: Not on Google Docs page');
          sendResponse({ success: false, error: 'Not on Google Docs page' });
        }
        break;
        
      case 'startSchyzeReview':
        // Start Schyze AI review directly
        console.log('ScholarOwl content: Starting Schyze review');
        if (window.location.hostname === 'docs.google.com') {
          startSchyzeReview();
          sendResponse({ success: true });
        } else {
          console.error('ScholarOwl content: Not on Google Docs page');
          sendResponse({ success: false, error: 'Not on Google Docs page' });
        }
        break;

      case 'getDocsSelection': 
        console.log('[ScholarOwl] Received getDocsSelection');
        
        navigator.clipboard.readText()
          .then(text => {
            const clean = text.trim();
            if (clean) {
              sendResponse({text: clean});
            } else {
              sendResponse({text: '', error: 'No text selected'});
            }
          })
          .catch(err => {
            console.error('Clipboard read error:', err);
            sendResponse({text: '', error: 'Clipboard read error' + err.message});
          });
        return true;
    

      case 'insertCitation':
        // Insert the citation into the document (Google Docs)
        console.log('ScholarOwl content: Inserting citation');
        if (message.citation) {
          insertCitation(message.citation);
          sendResponse({ success: true });
        } else {
          console.error('ScholarOwl content: No citation provided');
          sendResponse({ success: false, error: 'No citation provided' });
        }
        break;
        
      case 'showNotification':
        // Show a notification in the page
        console.log('ScholarOwl content: Showing notification');
        if (message.message) {
          showNotification(message.message);
          sendResponse({ success: true });
        } else {
          console.error('ScholarOwl content: No notification message provided');
          sendResponse({ success: false, error: 'No message provided' });
        }
        break;
      
      case '__get_pdf_real_url__':
        sendResponse({ url: getRealPdfUrl() });
        break;
      
      case 'fetchPdfBase64':
        fetchPdfAsBase64(message.url)
          .then(b64 => sendResponse({ b64 }))
          .catch(err => sendResponse({ error: err.message }));
        return true;   // keep message port open
        
        
      default:
        console.warn('ScholarOwl content: Unknown message action:', message.action);
        sendResponse({ error: 'Unknown action' });
    }
  } catch (error) {
    console.error('ScholarOwl content: Error handling message:', error);
    sendResponse({ error: error.message || 'Error processing request' });
  }
  
  return true; // Keep the message channel open for async responses
}

// Show a notification in the page
function showNotification(message) {
  // Create notification element
  const notification = document.createElement('div');
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    background-color: #16a34a;
    color: white;
    padding: 12px 16px;
    border-radius: 8px;
    font-family: Arial, sans-serif;
    font-size: 14px;
    z-index: 10000;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    max-width: 300px;
    line-height: 1.4;
  `;
  notification.textContent = message;
  
  // Add to page
  document.body.appendChild(notification);
  
  // Remove after 5 seconds
  setTimeout(() => {
    notification.style.opacity = '0';
    notification.style.transition = 'opacity 0.5s ease';
    
    // Remove from DOM after fade out
    setTimeout(() => {
      notification.remove();
    }, 500);
  }, 5000);
}

// Handle Google Scholar pages
function handleGoogleScholar() {
  console.log('ScholarOwl: Handling Google Scholar page');
  
  // Create a mutation observer to handle dynamically loaded results
  const observer = new MutationObserver((mutations) => {
    // Check for new paper results and add buttons to them
    const results = document.querySelectorAll('.gs_r:not(.scholarowl-processed)');
    if (results.length > 0) {
      console.log(`ScholarOwl: Found ${results.length} new paper results`);
      results.forEach(result => {
        addScholarButton(result);
        // Mark as processed to avoid duplicate buttons
        result.classList.add('scholarowl-processed');
      });
    }
  });
  
  // Start observing the search results container
  const resultsContainer = document.querySelector('#gs_res_ccl_mid');
  if (resultsContainer) {
    observer.observe(resultsContainer, { childList: true, subtree: true });
    console.log('ScholarOwl: Observing search results container');
  }
  
  // Process any existing results
  const existingResults = document.querySelectorAll('.gs_r:not(.scholarowl-processed)');
  if (existingResults.length > 0) {
    console.log(`ScholarOwl: Found ${existingResults.length} existing paper results`);
    existingResults.forEach(result => {
      addScholarButton(result);
      result.classList.add('scholarowl-processed');
    });
  }
}

// Handle Google Docs pages
function handleGoogleDocs() {
  console.log('ScholarOwl: Handling Google Docs page');

  // Automatically extract and send fileId to background script
  const fileId = extractDocumentId();
  if (fileId) {
    console.log('ScholarOwl: Sending fileId to background script:', fileId);
    chrome.runtime.sendMessage({ 
      action: 'fileId', 
      fileId: fileId 
    });
  } else {
    console.warn('ScholarOwl: Could not extract fileId from current URL');
  }

  addDocsButton();

  const interval = setInterval(() => {
    const editor = document.querySelector('div.kix-appview-editor');
    if (!editor) return;

    clearInterval(interval);
    console.log('[ScholarOwl] Editor detected, attaching drop listener');

    editor.addEventListener('dragover', (e) => e.preventDefault());

    editor.addEventListener('drop', async (event) => {
      event.preventDefault(); // 🔒 prevent default text insertion
      event.stopPropagation();

      // const sel = window.getSelection();
      // if (sel && sel.rangeCount > 0) {
      //   sel.getRangeAt(0).deleteContents();
      // }

      const raw = event.dataTransfer?.getData('application/x-scholarowl');
      if (!raw) return;

      try {
        const paper = JSON.parse(raw);
        if (!paper || !paper.id || !paper.title) return;
        
        console.log('[ScholarOwl Dropped raw:', raw);
        console.log('[ScholarOwl] Parsed paper:', paper);

        // 🔁 Call background to generate citation
        const citation = await new Promise((resolve, reject) => {
          chrome.runtime.sendMessage({
            action: 'generateCitation',
            data: paper
          }, response => {
            chrome.storage.local.get(['citationStyle'], ({ citationStyle }) => {
              const style = citationStyle || 'apa'; // fallback
              const formatted = response?.[style];
        
              if (formatted) {
                console.log(`[ScholarOwl] Using ${style} citation:`, formatted);
                resolve(formatted);
              } else {
                console.error('[ScholarOwl] Citation not available for selected style:', citationStyle);
                resolve(response?.apa || 'Citation unavailable.');
              }
            });
          });
        });
        

        // ✅ Insert citation (or fallback to clipboard)
        const success = document.execCommand('insertText', false, citation);
        if (!success) {
          await navigator.clipboard.writeText(citation);
          showNotification('📋 Citation copied! Use ⌘+V or Ctrl+V to paste.');
        } else {
          showNotification('✅ Citation inserted!');
        }

      } catch (err) {
        console.error('ScholarOwl: Drop failed', err);
        showNotification('❌ Failed to insert citation');
      }
    });
  }, 1000);
}

// Function to show the Google Docs specific UI
function showGoogleDocsInterface(activeTab = 'research') {
  console.log('ScholarOwl: Showing Google Docs interface with tab:', activeTab);
  
  // Check if we already have the interface open
  const existingSidebar = document.querySelector('.scholarowl-docs-sidebar');
  if (existingSidebar) {
    console.log('ScholarOwl: Docs interface already open, switching to tab:', activeTab);
    // If the interface is already open, just switch to the requested tab
    const tabButton = existingSidebar.querySelector(`.scholarowl-tab[data-tab="${activeTab}"]`);
    if (tabButton) {
      tabButton.click();
    }
    return;
  }
  
  // Create a sidebar container
  const sidebar = document.createElement('div');
  sidebar.className = 'scholarowl-docs-sidebar';
  sidebar.style.cssText = `
    position: fixed;
    top: 0;
    right: 0;
    width: 320px;
    height: 100vh;
    background-color: #000000;
    box-shadow: -2px 0 10px rgba(0,0,0,0.5);
    border-left: 1px solid #22c55e;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    font-family: 'Google Sans', Roboto, Arial, sans-serif;
    overflow: hidden;
    transition: transform 0.3s ease;
  `;
  
  // Add header
  const header = document.createElement('div');
  header.style.cssText = `
    background-color: #000000;
    color: #ffffff;
    padding: 12px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid #333333;
  `;
  
  const title = document.createElement('h2');
  title.textContent = 'ScholarOwl Assistant';
  title.style.cssText = `
    margin: 0;
    font-size: 16px;
    font-weight: 500;
  `;
  
  const closeButton = document.createElement('button');
  closeButton.innerHTML = '&times;';
  closeButton.style.cssText = `
    background: none;
    border: none;
    color: white;
    font-size: 20px;
    cursor: pointer;
    padding: 0 4px;
  `;
  closeButton.addEventListener('click', () => {
    sidebar.style.transform = 'translateX(100%)';
    setTimeout(() => sidebar.remove(), 300);
  });
  
  header.appendChild(title);
  header.appendChild(closeButton);
  
  // Add tabs
  const tabs = document.createElement('div');
  tabs.style.cssText = `
    display: flex;
    border-bottom: 1px solid #333333;
  `;
  
  const tabItems = [
    { id: 'research', label: 'Research', icon: 'search' },
    { id: 'edits', label: 'Edits', icon: 'edit' },
    { id: 'schyze', label: 'Schyze', icon: 'rate_review' }
  ];
  
  tabItems.forEach(tab => {
    const tabButton = document.createElement('button');
    tabButton.dataset.tab = tab.id;
    tabButton.className = 'scholarowl-tab';
    tabButton.style.cssText = `
      flex: 1;
      background: none;
      border: none;
      padding: 12px 8px;
      font-size: 14px;
      cursor: pointer;
      color: ${tab.id === activeTab ? '#22c55e' : '#cccccc'};
      border-bottom: ${tab.id === activeTab ? '2px solid #22c55e' : 'none'};
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    `;
    
    // Icon
    const icon = document.createElement('span');
    icon.className = 'material-icons-outlined';
    icon.textContent = tab.icon;
    icon.style.fontSize = '18px';
    
    tabButton.appendChild(icon);
    tabButton.appendChild(document.createTextNode(tab.label));
    
    tabButton.addEventListener('click', () => {
      // Update active tab
      document.querySelectorAll('.scholarowl-tab').forEach(t => {
        t.style.color = '#cccccc';
        t.style.borderBottom = 'none';
      });
      tabButton.style.color = '#22c55e';
    tabButton.style.borderBottom = '2px solid #22c55e';
      
      // Show corresponding tab content
      document.querySelectorAll('.scholarowl-tab-content').forEach(c => {
        c.style.display = 'none';
      });
      document.querySelector(`.scholarowl-tab-content[data-tab="${tab.id}"]`).style.display = 'block';
    });
    
    tabs.appendChild(tabButton);
  });
  
  // Add content area
  const content = document.createElement('div');
  content.style.cssText = `
    flex: 1;
    overflow-y: auto;
    padding: 16px;
  `;
  
  // Create content for each tab
  const researchContent = document.createElement('div');
  researchContent.className = 'scholarowl-tab-content';
  researchContent.dataset.tab = 'research';
  researchContent.style.display = activeTab === 'research' ? 'block' : 'none';
  researchContent.innerHTML = `
    <div style="margin-bottom: 16px;">
      <h3 style="font-size: 16px; margin: 0 0 8px 0; color: white;">Research Assistant</h3>
      <p style="color: #cccccc; font-size: 14px; margin: 0 0 16px 0;">Search for academic papers and research materials.</p>
      
      <input id="docs-search-input" type="text" placeholder="Search for papers..." style="
        width: 100%;
        padding: 8px 12px;
        border: 1px solid #333333;
        border-radius: 4px;
        font-size: 14px;
        margin-bottom: 16px;
        background-color: #1a1a1a;
        color: white;
      ">
      
      <button id="docs-search-btn" style="
        background-color: #22c55e;
        color: white;
        border: none;
        padding: 8px 12px;
        border-radius: 4px;
        font-size: 14px;
        cursor: pointer;
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
      ">
        <span class="material-icons-outlined" style="font-size: 16px;">search</span>
        Search Papers
      </button>

      <!-- Results Container -->
    <div id="docs-search-results" style="margin-top:16px;font-size:14px;color:#ffffff;"></div>
    </div>
  `;
  

  
  const editsContent = document.createElement('div');
  editsContent.className = 'scholarowl-tab-content';
  editsContent.dataset.tab = 'edits';
  editsContent.style.display = activeTab === 'edits' ? 'block' : 'none';
  editsContent.innerHTML = `
    <div style="margin-bottom: 16px;">
      <h3 style="font-size: 16px; margin: 0 0 8px 0; color: white;">Editing Assistant</h3>
      <p style="color: #cccccc; font-size: 14px; margin: 0 0 16px 0;">Please <strong>copy</strong> the text you want to edit in your document before clicking a button below.</p>

      
      <div style="display: grid; grid-template-columns: 1fr; gap: 8px;">
        <button id="checkGrammarBtn" style="
          background-color: #1a1a1a;
          border: 1px solid #333333;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: left;
          display: flex;
          align-items: center;
          gap: 8px;
          color: white;
        ">
          <span class="material-icons-outlined" style="color: #22c55e; font-size: 20px;">
            spellcheck
          </span>
          <div>
            <div style="font-weight: 500;">Fix Grammar</div>
            <div style="font-size: 12px; color: #cccccc;">Fix grammar and spelling errors</div>
          </div>
        </button>
        
        <button id="improveWritingBtn" style="
          background-color: #1a1a1a;
          border: 1px solid #333333;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: left;
          display: flex;
          align-items: center;
          gap: 8px;
          color: white;
        ">
          <span class="material-icons-outlined" style="color: #22c55e; font-size: 20px;">
            auto_fix_high
          </span>
          <div>
            <div style="font-weight: 500;">Improve Writing</div>
            <div style="font-size: 12px; color: #cccccc;">Enhance clarity and style</div>
          </div>
        </button>
        
        <button id="getSuggestionsBtn" style="
          background-color: #1a1a1a;
          border: 1px solid #333333;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: left;
          display: flex;
          align-items: center;
          gap: 8px;
          color: white;
        ">
          <span class="material-icons-outlined" style="color: #22c55e; font-size: 20px;">
            lightbulb
          </span>
          <div>
            <div style="font-weight: 500;">Get Suggestions</div>
            <div style="font-size: 12px; color: #cccccc;">Get individual suggestions for improvement</div>
          </div>
        </button>
      </div>
      
      <div>
        <div style="display: grid; grid-template-columns: 1fr; gap: 8px;">
          <button id="summarize-selection-btn" style="
            background-color: #1a1a1a;
            border: 1px solid #333333;
            padding: 12px;
            border-radius: 4px;
            font-size: 13px;
            cursor: pointer;
            text-align: left;
            display: flex;
            align-items: center;
            gap: 8px;
            color: white;
          ">
            <span class="material-icons-outlined" style="color: #22c55e; font-size: 20px;">
              summarize
            </span>
            <div>
              <div style="font-weight: 500;">Summarize Selection</div>
              <div style="font-size: 12px; color: #cccccc;">Get a summary of selected text</div>
            </div>
          </button>
          
          <button id="ask-question-btn" style="
            background-color: #1a1a1a;
            border: 1px solid #333333;
            padding: 12px;
            border-radius: 4px;
            font-size: 13px;
            cursor: pointer;
            text-align: left;
            display: flex;
            align-items: center;
            gap: 8px;
            color: white;
          ">
            <span class="material-icons-outlined" style="color: #22c55e; font-size: 20px;">
              help
            </span>
            <div>
              <div style="font-weight: 500;">Ask Question</div>
              <div style="font-size: 12px; color: #cccccc;">Ask a question about your text</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  `;

  // Output area
  const resultBox = document.createElement('div');
  resultBox.id = 'scholarowl-output-panel';
  resultBox.style.cssText = `
    background: #1a1a1a;
    border: 1px solid #333333;
    padding: 16px;
    margin-top: 20px;
    border-radius: 8px;
    font-size: 12px;
    line-height: 1.6;
    font-family: Arial, Helvetica, sans-serif;
    white-space: pre-wrap;
    color: #ffffff;
    max-height: 300px;
    overflow-y: auto;
    box-shadow: inset 0 1px 3px rgba(0,0,0,0.05);
  `;
    resultBox.textContent = ''; // initial empty
    editsContent.appendChild(resultBox);
  
  // Create Schyze content
  const schyzeContent = document.createElement('div');
  schyzeContent.className = 'scholarowl-tab-content';
  schyzeContent.dataset.tab = 'schyze';
  schyzeContent.style.display = activeTab === 'schyze' ? 'block' : 'none';
  schyzeContent.innerHTML = `
    <div style="margin-bottom: 16px;">
      <h3 style="font-size: 16px; margin: 0 0 8px 0; color: white;">Schyze AI Review</h3>
      <p style="color: #cccccc; font-size: 14px; margin: 0 0 16px 0;">Get AI-powered feedback and suggestions on your document with comments added directly to your Google Doc.</p>
      
      <!-- Optional Prompt Section -->
      <div style="margin-bottom: 16px;">
        <label style="color: white; font-size: 14px; font-weight: 500; display: block; margin-bottom: 8px;">Essay Prompt (Optional)</label>
        <textarea id="schyze-prompt" placeholder="Enter the prompt or question your essay is answering..." style="
          width: 100%;
          min-height: 60px;
          background: #1a1a1a;
          border: 1px solid #333333;
          border-radius: 4px;
          padding: 12px;
          color: white;
          font-size: 14px;
          font-family: Arial, sans-serif;
          resize: vertical;
          box-sizing: border-box;
        "></textarea>
      </div>
      
      <!-- Optional Audience Section -->
      <div style="margin-bottom: 16px;">
        <label style="color: white; font-size: 14px; font-weight: 500; display: block; margin-bottom: 8px;">Target Audience (Optional)</label>
        <input type="text" id="schyze-audience" placeholder="e.g., Academic peers, General public, High school students..." style="
          width: 100%;
          background: #1a1a1a;
          border: 1px solid #333333;
          border-radius: 4px;
          padding: 12px;
          color: white;
          font-size: 14px;
          font-family: Arial, sans-serif;
          box-sizing: border-box;
        ">
      </div>
      
      <button id="schyze-review-btn" style="
        background-color: #22c55e;
        color: white;
        border: none;
        padding: 12px 16px;
        border-radius: 4px;
        font-size: 14px;
        cursor: pointer;
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        margin-bottom: 16px;
      ">
        <span class="material-icons-outlined" style="font-size: 18px;">rate_review</span>
        Start AI Review
      </button>
      
      <div id="schyze-status" style="
        background: #1a1a1a;
        border: 1px solid #333333;
        padding: 16px;
        border-radius: 8px;
        font-size: 14px;
        color: #cccccc;
        display: none;
      ">
        <div id="schyze-progress">Starting review...</div>
      </div>
      

    </div>
  `;
  
  content.appendChild(researchContent);
  content.appendChild(editsContent);
  content.appendChild(schyzeContent);



  // Add event listeners for tab buttons
  sidebar.addEventListener('click', (e) => {
    console.log('raw click target:', e.target);

    // Find closest tab buttom
    const btn = e.target.closest('button');
    console.log('Closest button:', btn);
    if (!btn) return;

    // cheak whether there is a tab button
    const id = btn.id;
    console.log('Click on', btn.id);

    // Switch to the corresponding tab
    switch (id) {
      case 'improveWritingBtn':
        runWritingTask('improve');
        break;
      case 'checkGrammarBtn':
        runWritingTask('grammar');
        break;
      case 'getSuggestionsBtn':
        runWritingTask('suggest');
        break;
      case 'summarize-selection-btn':
        summarizeSection();
        break;
      case 'ask-question-btn':
        askQuestionSection();
        break;
      case 'schyze-review-btn':
        startSchyzeReview();
        break;
      default:
    }

  });
  
  // Footer
  const footer = document.createElement('div');
  footer.style.cssText = `
    padding: 12px 16px;
    border-top: 1px solid #333333;
    text-align: center;
    font-size: 12px;
    color: #cccccc;
  `;
  footer.textContent = 'Powered by ScholarOwl AI';
  
  // Assemble sidebar
  sidebar.appendChild(header);
  sidebar.appendChild(tabs);
  sidebar.appendChild(content);

  // wire up the new search box & button
const input = sidebar.querySelector('#docs-search-input');
const btn   = sidebar.querySelector('#docs-search-btn');
const out   = sidebar.querySelector('#docs-search-results');

btn.addEventListener('click', async () => {
  const q = input.value.trim();
  if (!q) {
    out.innerHTML = '<p style="color:#ef4444;">Please enter a search term.</p>';
    return;
  }
  out.innerHTML = '<p>Searching…</p>';

  // Send the query to background.js
  chrome.runtime.sendMessage({ action: 'SEARCH_PAPERS', query: q }, response => {
    if (response.error) {
      out.innerHTML = `<p style="color:#ef4444;">Error: ${response.error}</p>`;
      return;
    }

    const { papers } = response;
    if (!papers.length) {
      out.innerHTML = '<p>No results found.</p>';
    } else {
      out.innerHTML = papers.map(p => {
        // 🛡️ Escape double quotes in title before embedding in JSON string
        const paperData = {
          id: `semantic-${p.paperId}`,
          title: p.title,
          authors: p.authors.map(a => a.name).join(', '),
          year: p.year,
          venue: p.venue || '',
          url: `https://www.semanticscholar.org/paper/${p.paperId}`
        };

        // 🎯 Return full HTML block for each paper
        return `
          <div style="padding:8px;border-bottom:1px solid #333333;">
            <span 
              class="scholarowl-draggable"
              data-paper='${JSON.stringify(paperData)}'
              draggable="true"
              style="cursor:grab; font-weight:600; color:#22c55e; text-decoration:underline;"
            >
              ${p.title}
            </span>
            <div style="font-size:12px;color:#cccccc;">
              ${p.authors.map(a => a.name).join(', ')} — ${p.year}
            </div>
          </div>
        `;
      }).join('');
      document.querySelectorAll('.scholarowl-draggable').forEach(span => {
        span.addEventListener('dragstart', (e) => {
          const paperJson = span.getAttribute('data-paper');
          e.dataTransfer.setData('application/x-scholarowl', paperJson);
        });
      });
    }
  });
});


  sidebar.appendChild(footer);
  
  // Add to the document
  document.body.appendChild(sidebar);
  
  // Add necessary styles for material icons
  if (!document.getElementById('material-icons-css')) {
    const iconFont = document.createElement('link');
    iconFont.id = 'material-icons-css';
    iconFont.rel = 'stylesheet';
    iconFont.href = 'https://fonts.googleapis.com/icon?family=Material+Icons+Outlined';
    document.head.appendChild(iconFont);
  }
  
  console.log('ScholarOwl: Google Docs interface added');
}

// Extract paper information from the current page
function extractPaperInfo() {
  const host = window.location.hostname;
  
  if (host === 'scholar.google.com') {
    // Extract from Google Scholar
    const titleEl = document.querySelector('.gs_rt');
    const authorsEl = document.querySelector('.gs_a');
    const pdfLinkEl = document.querySelector('.gs_or_ggsm a');
    
    if (!titleEl || !authorsEl) return null;
    
    const title = titleEl.textContent.trim();
    const authorsText = authorsEl.textContent.trim();
    const pdfUrl = pdfLinkEl ? pdfLinkEl.href : null;

    // Extract authors and year
    let authors = '';
    let year = '';
    let venue = '';
    
    const authorYearMatch = authorsText.match(/^(.*?)-\s+(.+?),\s+(\d{4})/);
    if (authorYearMatch) {
      authors = authorYearMatch[1].trim();
      venue = authorYearMatch[2].trim();
      year = authorYearMatch[3].trim();
    } else {
      authors = authorsText.split(',')[0].trim();
    }
    
    // Get citation count if available
    let citationCount = 0;
    const citedByEl = document.querySelector('.gs_fl a:nth-child(3)');
    if (citedByEl) {
      const citationMatch = citedByEl.textContent.match(/Cited by (\d+)/);
      if (citationMatch) {
        citationCount = parseInt(citationMatch[1]);
      }
    }
    
    // Generate a unique ID for the paper
    const id = `scholar-${btoa(title).substring(0, 20)}`;
    
    return {
      id,
      title,
      authors,
      year,
      venue,
      citationCount,
      url: window.location.href,
      pdfUrl
    };
  } else if (host === 'docs.google.com') {
    // For Google Docs, we might be looking at a reference section
    // Here we would need to implement more advanced detection of paper references
    // For now, return null
    return null;
  }
  
  return null;
}

// Extract paper text from the current page
function extractPaperText() {
  const host = window.location.hostname;
  
  if (host === 'scholar.google.com') {
    // Extract abstract if available
    const abstractEl = document.querySelector('.gs_rs');
    if (abstractEl) {
      return abstractEl.textContent.trim();
    }
    
    // If no abstract, grab what text we can
    const titleEl = document.querySelector('.gs_rt');
    const authorsEl = document.querySelector('.gs_a');
    
    let text = '';
    if (titleEl) text += titleEl.textContent.trim() + '\n\n';
    if (authorsEl) text += authorsEl.textContent.trim() + '\n\n';
    
    return text;
  } else if (host === 'docs.google.com') {
    // For Google Docs, getting the text is more complex
    // We would need to get the selected text or paragraph
    // For now, return an empty string
    return '';
  } else if (host === 'www.google.com' || host === 'google.com') {
    // For Google Search pages, try to get stored paper info and return its text
    // This will work with the stored search result data
    return new Promise((resolve) => {
      chrome.storage.local.get(['currentPaper'], (result) => {
        console.log('ScholarOwl content: Checking stored paper for Google Search:', result);
        
        if (result.currentPaper) {
          // Check if it's from Google Search or has valid text
          if (result.currentPaper.source === 'google-search' || result.currentPaper.text || result.currentPaper.abstract) {
            const text = result.currentPaper.text || result.currentPaper.abstract || result.currentPaper.title || '';
            console.log('ScholarOwl content: Using stored paper text, length:', text.length);
            resolve(text);
            return;
          }
        }
        
        console.log('ScholarOwl content: No valid stored paper, using fallback');
        // Fallback: try to extract some text from the current page
        const mainContent = document.querySelector('main') || 
                           document.querySelector('#main') || 
                           document.querySelector('.main-content') ||
                           document.body;
        
        if (mainContent) {
          // Get a reasonable amount of text from the page
          const text = mainContent.textContent.trim().substring(0, 2000);
          console.log('ScholarOwl content: Using fallback text extraction, length:', text.length);
          resolve(text);
        } else {
          console.log('ScholarOwl content: No text available, returning empty string');
          resolve('No text available for this page.');
        }
      });
    });
  }
  
  return '';
}

// Add ScholarOwl button to Google Scholar pages
function addScholarButton(container) {
  // If no container is provided, exit
  if (!container) {
    console.error('ScholarOwl: No container provided to addScholarButton');
    return;
  }
  
  // Check if this container already has our button
  if (container.querySelector('.scholarowl-button')) {
    return;
  }
  
  // Look for where to add the button (links div, or create one if needed)
  let buttonContainer = container.querySelector('.gs_fl');
  if (!buttonContainer) {
    // If no links container exists, create one
    buttonContainer = document.createElement('div');
    buttonContainer.className = 'gs_fl';
    container.appendChild(buttonContainer);
  }
  
  // Create button
  const button = document.createElement('button');
  button.className = 'scholarowl-button';
  button.title = 'Generate AI summary of this paper';
  button.innerHTML = `<img src="https://framerusercontent.com/images/pDSDhJpclhnfRthCjYD24VVahlA.png?width=1024&height=1024" alt="Schowl Logo" style="width: 48px; height: 48px;">`;
  
  // Add click event
  button.addEventListener('click', (event) => {
    // Prevent event from bubbling up
    event.preventDefault();
    event.stopPropagation();
    
    // Store the current result element for later reference
    chrome.storage.local.set({ 'currentPaperResult': container.innerHTML });
    
    // Extract paper info from this specific result
    const paperInfo = extractPaperInfoFromResult(container);
    const titleEl = container.querySelector('.gs_rt');
    if (titleEl) {
      titleEl.setAttribute('draggable', 'true');
      titleEl.addEventListener('dragstart', (e) => {
        const info = extractPaperInfoFromResult(container);
        if (info) {
          e.dataTransfer.setData('text/plain', JSON.stringify(info));
          console.log('[ScholarOwl] Dragging paper info:', info);
        }
      });
    }

    if (paperInfo) {
      // Store the paper info for the popup
      chrome.storage.local.set({ 'currentPaper': paperInfo });
    }
    
    // Open extension popup
    chrome.runtime.sendMessage({ action: 'openPopup' });
    
    return false;
  });
  
  // Add to page
  buttonContainer.appendChild(button);
  
  console.log('ScholarOwl: Added button to paper result');
}

// Extract paper info from a specific search result element
function extractPaperInfoFromResult(resultElement) {
  if (!resultElement) return null;
  
  // Find paper title
  const titleEl = resultElement.querySelector('.gs_rt');
  // Find author info
  const authorsEl = resultElement.querySelector('.gs_a');
  // Find abstract
  const abstractEl = resultElement.querySelector('.gs_rs');
  // Find PDF link
  const pdfLinkEl = resultElement.querySelector('.gs_or_ggsm a') || resultElement.querySelector('.gs_ggsd a');
  
  if (!titleEl || !authorsEl) return null;
  
  // Extract title text, removing any HTML tags
  const titleLink = titleEl.querySelector('a');
  const title = titleLink ? titleLink.textContent.trim() : titleEl.textContent.trim();
  const paperUrl = titleLink ? titleLink.href : window.location.href;
  const pdfUrl = pdfLinkEl ? pdfLinkEl.href : null;
  // Parse author text to extract authors, year, and venue
  const authorsText = authorsEl.textContent.trim();
  let authors = '';
  let year = '';
  let venue = '';
  
  const authorYearMatch = authorsText.match(/^(.*?)-\s+(.+?),\s+(\d{4})/);
  if (authorYearMatch) {
    authors = authorYearMatch[1].trim();
    venue = authorYearMatch[2].trim();
    year = authorYearMatch[3].trim();
  } else {
    // Fallback parsing
    const parts = authorsText.split('-');
    if (parts.length > 0) {
      authors = parts[0].trim();
      
      // Try to extract year with a more lenient regex
      const yearMatch = authorsText.match(/\b(19|20)\d{2}\b/);
      if (yearMatch) {
        year = yearMatch[0];
      }
      
      // Try to extract venue
      if (parts.length > 1) {
        venue = parts[1].trim();
        // Remove year from venue if present
        if (year) {
          venue = venue.replace(year, '').replace(/,\s*$/, '').trim();
        }
      }
    }
  }
  
  // Extract citation count if available
  let citationCount = 0;
  /*
  const citedByEl = resultElement.querySelector('.gs_fl a');
  if (citedByEl) {
    const citationMatch = citedByEl.textContent.match(/Cited by (\d+)/);
    if (citationMatch) {
      citationCount = parseInt(citationMatch[1]);
    }
  }
    */
  const linkElements = resultElement.querySelectorAll('.gs_fl a');

  for (const link of linkElements) {
    if (link.textContent.includes('Cited by')) {
      const citationMatch = link.textContent.match(/Cited by (\d+)/);
      if (citationMatch) {
        citationCount = parseInt(citationMatch[1]);
        break;
      }
    }
  }

  
  // Extract abstract if available
  const abstract = abstractEl ? abstractEl.textContent.trim() : '';
  const text = abstract
  
  // Generate a unique ID for the paper based on title
  const id = `scholar-${btoa(title).substring(0, 20)}`;
  
  return {
    id,
    title,
    authors,
    year,
    venue,
    citationCount,
    url: paperUrl,
    abstract,
    text,
    pdfUrl
  };
}


// Add ScholarOwl button to Google Docs
function addDocsButton() {
  // Check if button already exists
  if (document.querySelector('.scholarowl-docs-button')) return;
  
  // Wait for the Google Docs interface to fully load
  const checkForDocsToolbar = setInterval(() => {
    // Look for the Google Docs toolbar
    const toolbar = document.querySelector('.docs-titlebar-buttons') || 
                    document.querySelector('.menu-bar') || 
                    document.querySelector('.docs-toolbar-wrapper');
    
    if (toolbar) {
      clearInterval(checkForDocsToolbar);
      
      // Create button container
      const buttonContainer = document.createElement('div');
      buttonContainer.className = 'scholarowl-docs-button';
      buttonContainer.style.cssText = `
        display: inline-block;
        margin-right: 8px;
        position: relative;
        vertical-align: middle;
      `;
      
      // Create button
      const button = document.createElement('button');
      button.title = 'Open ScholarOwl AI Research Assistant';
      button.innerHTML = `<img src="https://framerusercontent.com/images/pDSDhJpclhnfRthCjYD24VVahlA.png?width=1024&height=1024" alt="Schowl Logo" style="width: 48px; height: 48px;">`;
      
      // Add click event
      button.addEventListener('click', () => {
        // Open the sidebar interface directly
        showGoogleDocsInterface('research');
      });
      
      // Add button to container
      buttonContainer.appendChild(button);
      
      // Insert at beginning of toolbar
      toolbar.insertBefore(buttonContainer, toolbar.firstChild);
      
      console.log('ScholarOwl: Added button to Google Docs toolbar');
    }
  }, 1000); // Check every second
  
  // Stop checking after 10 seconds to prevent infinite loop
  setTimeout(() => {
    clearInterval(checkForDocsToolbar);
    console.log('ScholarOwl: Timeout waiting for Google Docs toolbar');
  }, 10000);
}

// Insert citation into Google Docs
function insertCitation(citation) {
  // This would require more complex integration with Google Docs API
  // For now, we'll use a simple approach and place it in the clipboard
  navigator.clipboard.writeText(citation);
  
  // Show a notification
  const notification = document.createElement('div');
  notification.style.cssText = `
    position: fixed;
    top: 10px;
    right: 10px;
    background-color: #22c55e;
    color: white;
    padding: 10px 15px;
    border-radius: 4px;
    z-index: 10000;
    font-family: Arial, sans-serif;
    font-size: 14px;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2);
  `;
  notification.textContent = 'Citation copied to clipboard. Paste it into your document.';
  
  document.body.appendChild(notification);
  
  // Remove after 3 seconds
  setTimeout(() => {
    notification.remove();
  }, 3000);
}

// Run writing task
function runWritingTask(task) {
  console.log('[ScholarOwl] Running writing task:', task);
  // Read text from clipboard
  navigator.clipboard.readText().then((raw) => {
    const text = raw.trim();

    if (!text) {
      showNotification('No text selected. Please copy text to the clipboard.');
      return;
    }

    // Send message to background script
    chrome.runtime.sendMessage(
      {
        action: 'writingTask',
        task: task,
        text: text,
      },
      ({ result, error }) => {
        if (error) {
          showNotification(`Error: ${error}`);
          return;
        }

        // Write edited text to clipboard
        // Ensure document is focused before clipboard operation
        window.focus();
        navigator.clipboard.writeText(result)
          .then(() => {
            showNotification('Edited text copied to clipboard.');

            // Update the output panel
            const outputEl = document.getElementById('scholarowl-output-panel');
            if (outputEl) {
              outputEl.textContent = result;
            }
          })
          .catch(err => {
            console.error('ScholarOwl: Failed to copy text to clipboard', err);
            showNotification('Failed to copy edited text to clipboard: ' + err.message);
          });
      }
    );
  })
  .catch(err => {
    console.error('ScholarOwl: Failed to read clipboard text', err);
    showNotification('Failed to read clipboard text: ' + err.message);
  });
  
}

function summarizeSection() {
  navigator.clipboard.readText().then(raw => {
    const text = raw.trim();
    if (!text) {
      showNotification('No text selected. Please copy text to the clipboard.');
      return;
    }
    // send to background.summarizePaper
    chrome.runtime.sendMessage({
      action: 'summarizePaper',
      data: {
        id: 'selection',       // arbitrary ID for a “selection” summary
        text: text
      }
    }, result => {
      if (result.error) {
        showNotification('Error: ' + result.error);
        return;
      }

      const summary = result.shortSummary || result;
      const out = document.getElementById('scholarowl-output-panel');
      if (out) {
        out.textContent = summary;
      } else {
        console.warn('ScholarOwl: scholarowl-output-panel element not found');
        showNotification('Summary: ' + summary);
      }

    });
  }).catch(err => {
    console.error('ScholarOwl: clipboard read failed', err);
    showNotification('Failed to read clipboard: ' + err.message);
  });
}

function askQuestionSection() {
  navigator.clipboard.readText().then(raw => {
    const context = raw.trim();
    if (!context) {
      showNotification('No text selected. Please copy text to the clipboard.');
      return;
    }
    const question = prompt('What question do you have about the selected text?');
    if (!question) return;
 
    chrome.runtime.sendMessage({
      action: 'askQuestion',
      data: { question, context }
    }, result => {
      if (result.error) {
        showNotification('Error: ' + result.error);
        return;
      }
 
      // render into the sidebar
      const answer = result.answer || result;
      const out = document.getElementById('scholarowl-output-panel');
      if (out) {
        out.textContent = answer;
      } else {
        console.warn('ScholarOwl: scholarowl-output-panel element not found');
        showNotification('Answer: ' + answer);
      }
    });
  }).catch(err => {
    console.error('ScholarOwl: clipboard read failed', err);
    showNotification('Failed to read clipboard: ' + err.message);
  });
}

async function insertTextIntoDocument(documentId, text, token) {
  const insertionIndex = (await getDocumentContent(documentId, token, true)).length;

  // Type text directly into the document character by character
  await typeTextIntoDocument(documentId, text, token, insertionIndex);
}

// Function to type text directly into the Google Docs document character by character
async function typeTextIntoDocument(documentId, text, token, startIndex) {
  const characters = text.split('');
  let currentIndex = startIndex;
  
  // Group characters into small batches to reduce API calls while maintaining typing effect
  const batchSize = 3; // Insert 3 characters at a time
  const batches = [];
  
  for (let i = 0; i < characters.length; i += batchSize) {
    batches.push(characters.slice(i, i + batchSize).join(''));
  }
  
  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    
    // Insert the batch of characters
    const requests = [
      {
        insertText: {
          location: {
            segmentId: '', // Main body
            index: currentIndex
          },
          text: batch
        }
      },
      {
        updateTextStyle: {
          range: {
            startIndex: currentIndex,
            endIndex: currentIndex + batch.length
          },
          textStyle: {
            strikethrough: false,
            backgroundColor: null
          },
          fields: 'strikethrough,backgroundColor'
        }
      }
    ];

    try {
      await fetch(`https://docs.googleapis.com/v1/documents/${documentId}:batchUpdate`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      });
      
      currentIndex += batch.length;
      
      // Delay between batches to create typing effect (longer delay to avoid rate limits)
       if (i < batches.length - 1) {
         await new Promise(resolve => setTimeout(resolve, 800)); // 800ms between batches to avoid 429 errors
       }
    } catch (error) {
      console.error('Error inserting text batch:', error);
      // If we hit rate limits, fall back to inserting remaining text at once
      const remainingText = batches.slice(i).join('');
      const fallbackRequests = [
        {
          insertText: {
            location: {
              segmentId: '',
              index: currentIndex
            },
            text: remainingText
          }
        },
        {
          updateTextStyle: {
            range: {
              startIndex: currentIndex,
              endIndex: currentIndex + remainingText.length
            },
            textStyle: {
              strikethrough: false,
              backgroundColor: null
            },
            fields: 'strikethrough,backgroundColor'
          }
        }
      ];
      
      await fetch(`https://docs.googleapis.com/v1/documents/${documentId}:batchUpdate`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests: fallbackRequests }),
      });
      break;
    }
  }
}

async function getRealPdfUrl() {
  const embed = document.querySelector(
    'embed[type="application/x-google-chrome-pdf"]'
  );
  if (!embed) return null;

  // 1) prefer original-url attribute (public URL)
  const real = embed.getAttribute('original-url');
  if (real && real.startsWith('http')) return real;

  // 2) fallback to src if it is http/https
  const src = embed.src || '';
  return src.startsWith('http') ? src : null;
}

async function fetchPdfAsBase64(url) {
  const blob = await fetch(url).then(r => r.blob()); 
  const buffer = await blob.arrayBuffer();
  return btoa(String.fromCharCode(...new Uint8Array(buffer)));
}

// Handle Google Search pages
function handleGoogleSearch() {
  console.log('ScholarOwl: Handling Google Search page');
  console.log('ScholarOwl: Current URL:', window.location.href);
  console.log('ScholarOwl: Page title:', document.title);
  
  // Add a delay to ensure the page is fully loaded
  setTimeout(() => {
    console.log('ScholarOwl: Starting to process Google Search results');
    console.log('ScholarOwl: DOM ready state:', document.readyState);
    
    // Process existing results first
    processGoogleSearchResults();
    
    // Create a mutation observer to handle dynamically loaded results
    const observer = new MutationObserver((mutations) => {
      console.log('ScholarOwl: Mutation detected on Google Search, mutations:', mutations.length);
      processGoogleSearchResults();
    });
    
    // Start observing the search results container
    const resultsContainer = document.querySelector('#search') || 
                           document.querySelector('#rso') || 
                           document.querySelector('#center_col') ||
                           document.body;
    
    console.log('ScholarOwl: Results container found:', !!resultsContainer);
    if (resultsContainer) {
      observer.observe(resultsContainer, { childList: true, subtree: true });
      console.log('ScholarOwl: Observing search results container:', resultsContainer.id || resultsContainer.className);
    }
    
  }, 2000); // Wait 2 seconds for page to load
}

// Process Google Search results
function processGoogleSearchResults() {
  // Try multiple selectors to find search results (updated for current Google)
  const selectors = [
    '.MjjYud:not(.scholarowl-processed)',
    '.g:not(.scholarowl-processed)',
    '.tF2Cxc:not(.scholarowl-processed)',
    '.rc:not(.scholarowl-processed)',
    'div[data-ved]:not(.scholarowl-processed)'
  ];
  
  let results = [];
  for (const selector of selectors) {
    results = document.querySelectorAll(selector);
    console.log(`ScholarOwl: Trying selector ${selector}, found ${results.length} results`);
    if (results.length > 0) {
      console.log(`ScholarOwl: Found ${results.length} results with selector: ${selector}`);
      break;
    }
  }
  
  if (results.length === 0) {
    console.log('ScholarOwl: No search results found with any selector');
    // Debug: log available elements
    console.log('ScholarOwl: Available elements:', document.querySelectorAll('div').length);
    return;
  }
  
  // Process ALL results, not just the first 3
  results.forEach((result, index) => {
    console.log(`ScholarOwl: Processing result ${index + 1}`);
    
    // Skip search tabs at the top of the page
    if (isSearchTab(result)) {
      console.log(`ScholarOwl: Skipping search tab ${index + 1}`);
      result.classList.add('scholarowl-processed');
      return;
    }
    
    // Only add buttons to valid web results (not knowledge panels, ads, etc.)
    if (isValidWebResult(result)) {
      addGoogleSearchButton(result);
      console.log(`ScholarOwl: Added button to result ${index + 1}`);
    }
    
    // Mark as processed to avoid duplicate buttons
    result.classList.add('scholarowl-processed');
  });
}

// Check if element is a search tab at the top of Google Search
function isSearchTab(element) {
  if (!element) {
    return false;
  }
  
  // Check if element is in the search tabs navigation
  const isInTabsNav = element.closest('[role="navigation"]') !== null;
  
  // Check if element has tab-like classes or attributes
  const hasTabClasses = element.classList.contains('hdtb-mitem') || 
                       element.classList.contains('MUFPAc') ||
                       element.classList.contains('NZmxZe');
  
  // Check if element is in the tabs area at the top
  const isInTabsArea = element.closest('#top_nav') !== null ||
                      element.closest('.MUFPAc') !== null ||
                      element.closest('.hdtb-mitem') !== null;
  
  // Check if element contains typical tab text
  const tabKeywords = ['all', 'images', 'videos', 'news', 'maps', 'shopping', 'books', 'flights', 'finance'];
  const containsTabKeyword = tabKeywords.some(keyword => 
    element.textContent.toLowerCase().includes(keyword));
  
  // Return true if any of the tab conditions are met
  return (isInTabsNav || hasTabClasses || isInTabsArea) && containsTabKeyword;
}

// Check if this is a valid web result (not ads, knowledge panels, etc.)
function isValidWebResult(resultElement) {
  if (!resultElement) {
    return false;
  }
  
  // Must have a proper link to an external website
  const link = resultElement.querySelector('a[href]') || resultElement.querySelector('h3 a');
  if (!link || !link.href) {
    return false;
  }
  
  const url = link.href;
  
  // Must be HTTP/HTTPS URL
  if (!url.startsWith('http')) {
    return false;
  }
  
  // Exclude obvious Google services and ads
  const excludedPatterns = [
    'accounts.google.com',
    'support.google.com',
    'policies.google.com',
    'maps.google.com',
    'images.google.com'
  ];
  
  // Check if URL is from excluded domains
  if (excludedPatterns.some(pattern => url.includes(pattern))) {
    return false;
  }
  
  // Check for ads
  if (resultElement.querySelector('[data-text-ad]') || 
      resultElement.textContent.toLowerCase().includes('sponsored')) {
    return false;
  }
  
  return true;
}

// Add ScholarOwl button to Google Search results
function addGoogleSearchButton(container) {
  console.log('ScholarOwl: Attempting to add button to container');
  
  // If no container is provided, exit
  if (!container) {
    console.error('ScholarOwl: No container provided to addGoogleSearchButton');
    return;
  }
  
  // Check if this container already has our button
  if (container.querySelector('.scholarowl-button')) {
    console.log('ScholarOwl: Button already exists in this container');
    return;
  }
  
  // Find the main link in the result (updated selectors for current Google)
  const mainLink = container.querySelector('h3 a') || 
                   container.querySelector('a[jsname]') ||
                   container.querySelector('a[data-ved]') ||
                   container.querySelector('a[href]');
  
  if (!mainLink) {
    console.log('ScholarOwl: No main link found in search result');
    return;
  }
  
  const url = mainLink.href;
  const title = mainLink.textContent.trim();
  
  if (!url || !title) {
    console.log('ScholarOwl: URL or title missing from search result');
    return;
  }
  
  // Create button exactly like Google Scholar
  const button = document.createElement('button');
  button.className = 'scholarowl-button google-search';
  button.title = 'Generate AI summary of this webpage';
  button.textContent = 'Schowl';
  
  // Add click event (same as Scholar)
  button.addEventListener('click', (event) => {
    // Prevent event from bubbling up
    event.preventDefault();
    event.stopPropagation();
    
    console.log('ScholarOwl: Button clicked for:', url);
    
    // Store the current result element for later reference
    chrome.storage.local.set({ 'currentSearchResult': container.innerHTML });
    
    // Extract info from this specific result
    const resultInfo = extractResultInfoFromGoogleSearch(container);
    
    if (resultInfo) {
      // Store the result info for the popup
      chrome.storage.local.set({ 'currentPaper': resultInfo });
      console.log('ScholarOwl: Stored search result info:', resultInfo);
    }
    
    // Open extension popup
    chrome.runtime.sendMessage({ action: 'openPopup' });
    
    return false;
  });
  
  // Find a good place to insert the button (updated selectors for current Google)
  let buttonContainer = container.querySelector('.TbwUpd, .qLRx3b, .iUh30, .byrV5b, .qzEoUe, .B6fmyf, .Zu0yb');
  
  if (buttonContainer) {
    // Add the button to the existing cite/URL container
    const buttonWrapper = document.createElement('span');
    buttonWrapper.className = 'scholarowl-button-wrapper'; // Add a class for styling
    buttonWrapper.appendChild(button);
    buttonContainer.appendChild(buttonWrapper);
    console.log('ScholarOwl: Added button to cite area');
  } else {
    // Fallback: create our own container like in Scholar
    const fallbackContainer = document.createElement('div');
    fallbackContainer.className = 'scholarowl-fallback-container'; // Add a class for styling
    fallbackContainer.appendChild(button);
    container.appendChild(fallbackContainer);
    console.log('ScholarOwl: Added button with fallback container');
  }
  
  console.log('ScholarOwl: Successfully added button to Google Search result');
}

// Extract info from a Google Search result
function extractResultInfoFromGoogleSearch(resultElement) {
  if (!resultElement) return null;
  
  // Find title and URL
  const titleLink = resultElement.querySelector('h3 a') || resultElement.querySelector('a[href]');
  if (!titleLink) return null;
  
  const title = titleLink.textContent.trim();
  const url = titleLink.href;
  
  // Try to find snippet/description
  const snippetElement = resultElement.querySelector('[data-content-feature="1"]') || 
                         resultElement.querySelector('.VwiC3b') ||
                         resultElement.querySelector('.s3v9rd');
  
  let abstract = '';
  if (snippetElement) {
    abstract = snippetElement.textContent.trim();
  }
  
  // Generate a unique ID for this result
  const id = `google-search-${btoa(url).replace(/[^a-zA-Z0-9]/g, '').substring(0, 20)}`;
  
  return {
    id: id,
    title: title,
    url: url,
    source: 'google-search',
    authors: '',
    year: '',
    venue: '',
    abstract: abstract,
    text: abstract || title, // Use abstract as initial text
    citationCount: 0
  };
}

// Start Schyze AI review function
async function startSchyzeReview() {
  console.log('ScholarOwl: Starting Schyze AI review');
  
  // Show status panel and disable button
  const statusPanel = document.getElementById('schyze-status');
  const progressDiv = document.getElementById('schyze-progress');
  const reviewBtn = document.getElementById('schyze-review-btn');
  
  if (statusPanel) statusPanel.style.display = 'block';
  if (reviewBtn) reviewBtn.disabled = true;
  
  function updateProgress(message) {
    if (progressDiv) progressDiv.textContent = message;
    console.log('ScholarOwl Schyze:', message);
  }
  
  try {
    updateProgress('Starting Schyze AI review...');
    
    // Get the document ID from the URL
    const documentId = extractDocumentId();
    if (!documentId) {
      throw new Error('Could not extract document ID from URL');
    }
    
    updateProgress('Authenticating with Google...');
    // Get Google OAuth token
    const token = await getGoogleAuthToken();
    if (!token) {
      throw new Error('Failed to authenticate with Google');
    }
    
    updateProgress('Reading document content...');
    // Get document content (returns extracted text directly)
    const documentText = await getDocumentContent(documentId, token);
    if (!documentText || documentText.length < 50) {
      throw new Error('Document appears to be empty or too short for review');
    }
    
    updateProgress('Generating AI review...');
    
    // Get optional prompt and audience context from input fields
    const promptElement = document.getElementById('schyze-prompt');
    const audienceElement = document.getElementById('schyze-audience');
    const prompt = promptElement ? promptElement.value.trim() : '';
    const audience = audienceElement ? audienceElement.value.trim() : '';
    
    // Generate AI review with context
    const aiReview = await generateAIReview(documentText, prompt, audience);
    
    updateProgress('Adding comments to document...');
    // Add comments to document
    await addCommentsToDocument(documentId, aiReview, token);
    
    updateProgress('✅ Schyze AI review completed! Check your document for new comments.');

    // Insert the revised draft into the document
    if (aiReview.revisedDraft) {
      updateProgress('Inserting revised draft into document...');
      const separator = '\n\n-----------------------------------------------------\n\n';
      const heading = 'Revised Draft Below\n\n';
      const fullRevisedContent = separator + heading + aiReview.revisedDraft;

      await insertTextIntoDocument(documentId, fullRevisedContent, token);
    }
    
    // Re-enable button after a delay
    setTimeout(() => {
      if (reviewBtn) reviewBtn.disabled = false;
    }, 3000);
    
  } catch (error) {
    console.error('ScholarOwl: Error during Schyze review:', error);
    updateProgress(`❌ Schyze review failed: ${error.message}`);
    
    // Re-enable button on error
    if (reviewBtn) reviewBtn.disabled = false;
  }
}

// Extract document ID from Google Docs URL
function extractDocumentId() {
  const url = window.location.href;
  const pathname = window.location.pathname;
  console.log('ScholarOwl: Extracting document ID from URL:', url);
  console.log('ScholarOwl: Pathname:', pathname);
  
  // Primary method: Extract from pathname using split
  // pathname format: /document/d/<fileId>/edit or /document/u/<user>/d/<fileId>/edit
  const pathParts = pathname.split('/');
  console.log('ScholarOwl: Path parts:', pathParts);
  
  let documentId = null;
  
  // Look for 'd' followed by the document ID
  const dIndex = pathParts.indexOf('d');
  if (dIndex !== -1 && dIndex + 1 < pathParts.length) {
    documentId = pathParts[dIndex + 1];
    console.log('ScholarOwl: Extracted document ID using pathname method:', documentId);
  }
  
  // Fallback: Try regex patterns if pathname method fails
  if (!documentId) {
    console.log('ScholarOwl: Pathname method failed, trying regex patterns...');
    const patterns = [
      /\/document\/d\/([a-zA-Z0-9-_]+)/, // Standard pattern
      /\/document\/u\/\d+\/d\/([a-zA-Z0-9-_]+)/, // User-specific pattern
      /[?&]id=([a-zA-Z0-9-_]+)/, // Query parameter pattern
      /\/file\/d\/([a-zA-Z0-9-_]+)/ // Alternative file pattern
    ];
    
    for (const pattern of patterns) {
      const match = url.match(pattern);
      if (match) {
        documentId = match[1];
        console.log('ScholarOwl: Matched regex pattern:', pattern.toString(), 'ID:', documentId);
        break;
      }
    }
  }
  
  if (!documentId) {
    console.error('ScholarOwl: Could not extract document ID from URL. URL structure may have changed.');
    console.error('ScholarOwl: Please ensure you are on a Google Docs document page.');
    console.error('ScholarOwl: Pathname parts:', pathParts);
  }
  
  console.log('ScholarOwl: Final extracted document ID:', documentId);
  return documentId;
}

// Get Google OAuth token
async function getGoogleAuthToken() {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({
        action: 'getAuthToken'
      }, (response) => {
        // Check for extension context invalidation
        if (chrome.runtime.lastError) {
          if (chrome.runtime.lastError.message && chrome.runtime.lastError.message.includes('Extension context invalidated')) {
            reject(new Error('Extension context invalidated. Please reload the page and try again.'));
          } else {
            reject(new Error(`Chrome runtime error: ${chrome.runtime.lastError.message}`));
          }
          return;
        }
        
        if (response && response.token) {
          resolve(response.token);
        } else {
          reject(new Error('Failed to get auth token'));
        }
      });
    } catch (error) {
      if (error.message && error.message.includes('Extension context invalidated')) {
        reject(new Error('Extension context invalidated. Please reload the page and try again.'));
      } else {
        reject(new Error(`Extension error: ${error.message}`));
      }
    }
  });
}

// Get stored document data from background script
async function getStoredDocumentData() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['currentDocument'], (result) => {
      if (result.currentDocument) {
        console.log('ScholarOwl: Retrieved stored document data:', result.currentDocument.title);
        resolve(result.currentDocument);
      } else {
        console.log('ScholarOwl: No stored document data found');
        resolve(null);
      }
    });
  });
}

// Get document content from Google Docs API
async function getDocumentContent(documentId, token) {
  console.log('ScholarOwl: Fetching document content for ID:', documentId);
  
  const response = await fetch(`https://docs.googleapis.com/v1/documents/${documentId}`, {
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  
  if (!response.ok) {
    const errorText = await response.text();
    console.error('ScholarOwl: Document fetch error:', response.status, response.statusText, errorText);
    
    if (response.status === 404) {
      throw new Error(`Document not found. Please ensure you have access to this document and try again.`);
    } else if (response.status === 403) {
      throw new Error(`Access denied. Please ensure you have permission to view this document.`);
    } else {
      throw new Error(`Failed to fetch document: ${response.status} ${response.statusText}`);
    }
  }
  
  const document = await response.json();
  
  // Extract text content directly using the simplified approach
  let fullText = "";
  if (document.body && document.body.content) {
    document.body.content.forEach(block => {
      if (block.paragraph && block.paragraph.elements) {
        block.paragraph.elements.forEach(element => {
          if (element.textRun && element.textRun.content) {
            fullText += element.textRun.content;
          }
        });
      }
    });
  }
  
  console.log('ScholarOwl: Extracted text length:', fullText.length);
  return fullText.trim();
}

// Extract text from Google Docs document structure
function extractTextFromDocument(document) {
  let text = '';
  
  if (document.body && document.body.content) {
    for (const element of document.body.content) {
      if (element.paragraph && element.paragraph.elements) {
        for (const paragraphElement of element.paragraph.elements) {
          if (paragraphElement.textRun && paragraphElement.textRun.content) {
            text += paragraphElement.textRun.content;
          }
        }
      }
    }
  }
  
  return text.trim();
}

// Generate AI review using Gemini API
async function generateAIReview(documentText, prompt = '', audience = '') {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({
        action: 'generateAIReview',
        text: documentText,
        prompt: prompt,
        audience: audience
      }, (response) => {
        // Check for extension context invalidation
        if (chrome.runtime.lastError) {
          if (chrome.runtime.lastError.message && chrome.runtime.lastError.message.includes('Extension context invalidated')) {
            reject(new Error('Extension context invalidated. Please reload the page and try again.'));
          } else {
            reject(new Error(`Chrome runtime error: ${chrome.runtime.lastError.message}`));
          }
          return;
        }
        
        if (response && response.review) {
          resolve(response.review);
        } else {
          reject(new Error(response?.error || 'Failed to generate AI review'));
        }
      });
    } catch (error) {
      if (error.message && error.message.includes('Extension context invalidated')) {
        reject(new Error('Extension context invalidated. Please reload the page and try again.'));
      } else {
        reject(new Error(`Extension error: ${error.message}`));
      }
    }
  });
}

// Add comments to document using Google Docs API batchUpdate with forward-only processing
async function addCommentsToDocument(documentId, aiReview, token) {
  if (!aiReview.comments || aiReview.comments.length === 0) {
    console.log('ScholarOwl: No comments to add');
    return;
  }
  
  // Initialize position tracker for forward-only processing
  let lastProcessedIndex = 1; // Start at 1 to avoid the first section break
  
  for (let i = 0; i < aiReview.comments.length; i++) {
    const comment = aiReview.comments[i];
    
    try {
      const result = await addSingleComment(documentId, comment, token, lastProcessedIndex);
      
      // Update position tracker to the end of the last processed text
      if (result && result.endIndex) {
        lastProcessedIndex = result.endIndex;
        console.log(`ScholarOwl: Updated position tracker to index ${lastProcessedIndex}`);
      }
      
      // Add delay between comments to avoid rate limiting
      if (i < aiReview.comments.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    } catch (error) {
      console.error('ScholarOwl: Error adding comment:', error);
    }
  }
}

// Test if document is accessible via Drive API
async function testDocumentAccess(documentId, token) {
  console.log('ScholarOwl: Testing document access for ID:', documentId);
  
  try {
    const response = await fetch(`https://docs.googleapis.com/v1/documents/${documentId}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('ScholarOwl: Document access test failed:', response.status, errorText);
      return false;
    }
    
    const document = await response.json();
    console.log('ScholarOwl: Document access test successful:', document.title);
    return true;
  } catch (error) {
    console.error('ScholarOwl: Document access test error:', error);
    return false;
  }
}

// Add a single comment to the document using Google Drive API with forward-only processing
async function addSingleComment(documentId, comment, token, startFromIndex = 1) {
  // First, test access
  const hasAccess = await testDocumentAccess(documentId, token);
  if (!hasAccess) {
    throw new Error('Cannot access document. Ensure you have permission to view and comment.');
  }

  // Get document content and find text indices
  const docResponse = await fetch(`https://docs.googleapis.com/v1/documents/${documentId}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  if (!docResponse.ok) {
    const errText = await docResponse.text();
    throw new Error(`Failed to fetch document: ${docResponse.status} - ${errText}`);
  }
  const doc = await docResponse.json();

  const indices = findTextIndices(doc, comment.text, startFromIndex);
  if (!indices) {
    console.warn('Could not find text to format:', comment.text);
    return { endIndex: startFromIndex }; // Return current position if text not found
  }

  console.log('ScholarOwl: Applying formatting to document ID:', documentId);
  console.log('ScholarOwl: Formatting range:', indices);


  // FIXED APPROACH: Use a single batch operation to avoid index shifting issues
  // The key is to do insertText BEFORE deleteContentRange to maintain proper indexing
  
  let requests = [];
  let replacementText = '';
  let textStyleRequests = [];
  
  if ((comment.type === 'Grammar' || comment.type === 'grammar') && comment.replacement) {
    // For grammar: create replacement text with replacement (green) + original (strikethrough)
    if (comment.replacement) {
      // Show replacement text (green) followed by original text (strikethrough)
      replacementText = `${comment.replacement} ${comment.text}`;
      
      // Delete original text first, then insert replacement + original
      requests.push({
        deleteContentRange: {
          range: {
            startIndex: indices.startIndex,
            endIndex: indices.endIndex
          }
        }
      });
      
      // Insert replacement + original text at the original start position
      requests.push({
        insertText: {
          location: {
            index: indices.startIndex
          },
          text: replacementText
        }
      });
      
      // Apply green background to replacement portion (at the beginning)
      textStyleRequests.push({
        updateTextStyle: {
          range: {
            startIndex: indices.startIndex,
            endIndex: indices.startIndex + comment.replacement.length
          },
          textStyle: {
            backgroundColor: {
              color: {
                rgbColor: {
                  red: 0.8,
                  green: 1.0,
                  blue: 0.8
                }
              }
            }
          },
          fields: 'backgroundColor'
        }
      });
      
      // Apply strikethrough to original text portion (after the space)
      textStyleRequests.push({
        updateTextStyle: {
          range: {
            startIndex: indices.startIndex + comment.replacement.length + 1, // +1 for space
            endIndex: indices.startIndex + comment.replacement.length + 1 + comment.text.length
          },
          textStyle: {
            strikethrough: true
          },
          fields: 'strikethrough'
        }
      });
    } else {
      // Just strikethrough if no replacement
      requests.push({
        updateTextStyle: {
          range: {
            startIndex: indices.startIndex,
            endIndex: indices.endIndex
          },
          textStyle: {
            strikethrough: true
          },
          fields: 'strikethrough'
        }
      });
    }
  } else {
    // For feedback: keep original text with underline, add feedback in yellow brackets
    if (comment.feedback) {
      replacementText = `[${comment.feedback}]`;
      
      // First apply underline to original text (before inserting feedback)
      textStyleRequests.push({
        updateTextStyle: {
          range: {
            startIndex: indices.startIndex,
            endIndex: indices.endIndex
          },
          textStyle: {
            underline: true
          },
          fields: 'underline'
        }
      });
      
      // Insert feedback text at the end of the original text
      requests.push({
        insertText: {
          location: {
            index: indices.endIndex
          },
          text: ` ${replacementText}`
        }
      });
      
      // Apply yellow background and italic to feedback portion
      textStyleRequests.push({
        updateTextStyle: {
          range: {
            startIndex: indices.endIndex + 1, // +1 for space
            endIndex: indices.endIndex + 1 + replacementText.length
          },
          textStyle: {
            italic: true,
            backgroundColor: {
              color: {
                rgbColor: {
                  red: 1.0,
                  green: 1.0,
                  blue: 0.8
                }
              }
            }
          },
          fields: 'italic,backgroundColor'
        }
      });
    } else {
      // Just underline if no feedback
      requests.push({
        updateTextStyle: {
          range: {
            startIndex: indices.startIndex,
            endIndex: indices.endIndex
          },
          textStyle: {
            underline: true
          },
          fields: 'underline'
        }
      });
    }
  }
  
  // Combine all requests
  const allRequests = [...requests, ...textStyleRequests];
  
  const batchUpdateRequest = {
    requests: allRequests
  };

  try {
    const response = await fetch(`https://docs.googleapis.com/v1/documents/${documentId}:batchUpdate`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(batchUpdateRequest)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('ScholarOwl: Formatting API error:', response.status, response.statusText, errorText);
      let errorData;
      try { errorData = JSON.parse(errorText); } catch (e) { errorData = { error: { message: errorText } }; }
      throw new Error(`Failed to apply formatting: ${response.status} - ${errorData.error?.message || response.statusText}`);
    }

    const result = await response.json();
    console.log('ScholarOwl: Formatting applied successfully:', result);
    
    // Calculate the end index after formatting for position tracking
    let endIndex;
    if ((comment.type === 'Grammar' || comment.type === 'grammar') && comment.replacement) {
      // For grammar corrections, we replaced the entire text
      endIndex = indices.startIndex + replacementText.length;
    } else if (comment.feedback) {
      // For feedback, we kept original text and appended feedback
      endIndex = indices.endIndex + 1 + replacementText.length; // +1 for space
    } else {
      // For simple underline, no text change
      endIndex = indices.endIndex;
    }
    return { ...result, endIndex: endIndex };
  } catch (error) {
    console.error('Error applying formatting:', error);
    throw error;
  }
}
function findTextIndices(doc, searchText, startFromIndex = 1) {
  let currentIndex = 1; // Start at 1 to avoid the first section break

  for (const element of doc.body.content) {
    if (element.paragraph && element.paragraph.elements) {
      // Track the start of this paragraph
      let paragraphStartIndex = currentIndex;
      let paragraphText = '';
      let textRunIndices = [];
      
      // Build paragraph text and track text run positions
      for (const paraEl of element.paragraph.elements) {
        if (paraEl.textRun && paraEl.textRun.content) {
          const textContent = paraEl.textRun.content;
          textRunIndices.push({
            startIndex: currentIndex,
            endIndex: currentIndex + textContent.length,
            content: textContent
          });
          paragraphText += textContent;
          currentIndex += textContent.length;
        } else if (paraEl.textRun) {
          // Handle empty text runs
          currentIndex += 1;
        }
      }
      
      // Skip this paragraph entirely if it ends before our starting position
      if (currentIndex <= startFromIndex) {
        continue;
      }

      // Check if search text is in this paragraph AND if it's at or after our starting position
      if (paragraphText.includes(searchText)) {
        const searchIndex = paragraphText.indexOf(searchText);
        const absoluteSearchIndex = paragraphStartIndex + searchIndex;
        
        // Skip if this occurrence is before our starting position (forward-only processing)
        if (absoluteSearchIndex < startFromIndex) {
          continue;
        }
        
        // Find which text run contains the search text
        let targetStartIndex = paragraphStartIndex;
        let targetEndIndex = paragraphStartIndex;
        let accumulatedLength = 0;
        
        for (const textRun of textRunIndices) {
          if (accumulatedLength <= searchIndex && searchIndex < accumulatedLength + textRun.content.length) {
            // Found the text run containing our search text
            const offsetInRun = searchIndex - accumulatedLength;
            targetStartIndex = textRun.startIndex + offsetInRun;
            targetEndIndex = Math.min(targetStartIndex + searchText.length, textRun.endIndex);

            // Adjust startIndex to include the character before if it's not the beginning of the document
            if (targetStartIndex > 1) {
              targetStartIndex -= 1;
            }

            // SIMPLIFIED APPROACH: Only use exact text match to avoid newline issues
            // The Google Docs API is very strict about ranges including newlines
            // So we'll stick to the exact search text without sentence extension
            
            // Ensure the range is within the current text run to avoid crossing boundaries
            // that might include newlines or paragraph breaks
            if (targetEndIndex > textRun.endIndex) {
              targetEndIndex = textRun.endIndex;
            }
            
            // Double-check that we're not at a paragraph boundary
            // by ensuring we stay within the current paragraph's content
            const maxParagraphIndex = paragraphStartIndex + paragraphText.length;
            if (targetEndIndex > maxParagraphIndex) {
              targetEndIndex = maxParagraphIndex;
            }
            
            return { startIndex: targetStartIndex, endIndex: targetEndIndex };
          }
          accumulatedLength += textRun.content.length;
        }
      }
    } else {
      // Handle non-paragraph elements (like section breaks)
      currentIndex += 1;
    }
  }

  return null;
}
