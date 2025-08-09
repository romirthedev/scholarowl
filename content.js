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
    background-color: white;
    box-shadow: -2px 0 10px rgba(0,0,0,0.1);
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
    background-color: #4f46e5;
    color: white;
    padding: 12px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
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
    border-bottom: 1px solid #e5e7eb;
  `;
  
  const tabItems = [
    { id: 'research', label: 'Research', icon: 'search' },
    { id: 'citations', label: 'Citations', icon: 'format_quote' },
    { id: 'writing', label: 'Writing', icon: 'edit' }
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
      color: ${tab.id === activeTab ? '#4f46e5' : '#64748b'};
      border-bottom: ${tab.id === activeTab ? '2px solid #4f46e5' : 'none'};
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
        t.style.color = '#64748b';
        t.style.borderBottom = 'none';
      });
      tabButton.style.color = '#4f46e5';
      tabButton.style.borderBottom = '2px solid #4f46e5';
      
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
      <h3 style="font-size: 16px; margin: 0 0 8px 0;">Research Assistant</h3>
      <p style="color: #64748b; font-size: 14px; margin: 0 0 16px 0;">Get help with your research paper. Please <strong>copy</strong> the text you want to Summarize or Ask Questions about in your document before clicking a button below.</p>
      
      <input id="docs-search-input" type="text" placeholder="Search for papers..." style="
        width: 100%;
        padding: 8px 12px;
        border: 1px solid #e5e7eb;
        border-radius: 4px;
        font-size: 14px;
        margin-bottom: 16px;
      ">
      
      <button id="docs-search-btn" style="
        background-color: #4f46e5;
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
    <div id="docs-search-results" style="margin-top:16px;font-size:14px;color:#1f2937;"></div>
    </div>
    
    <div style="margin-top: 24px;">
      <h3 style="font-size: 16px; margin: 0 0 8px 0;">Quick Actions</h3>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
        <button id="summarize-selection-btn" style="
          background-color: #f8fafc;
          border: 1px solid #e5e7eb;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: center;
        ">
          <span class="material-icons-outlined" style="
            display: block;
            margin: 0 auto 6px;
            color: #4f46e5;
            font-size: 20px;
          ">
            summarize
          </span>
          Summarize Selection
        </button>
        
        <button id="ask-question-btn" style="
          background-color: #f8fafc;
          border: 1px solid #e5e7eb;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: center;
        ">
          <span class="material-icons-outlined" style="
            display: block;
            margin: 0 auto 6px;
            color: #4f46e5;
            font-size: 20px;
          ">
            question_answer
          </span>
          Ask Question
        </button>
      </div>

      <div id="quick-action-result"
       style="margin-top:16px; padding:12px; border:1px solid #e5e7eb; border-radius:4px;
              background:#fff; max-height:300px; overflow:auto; font-size:13px; line-height:1.4;"
      ></div>
    </div>
  `;
  
  const citationsContent = document.createElement('div');
  citationsContent.className = 'scholarowl-tab-content';
  citationsContent.dataset.tab = 'citations';
  citationsContent.style.display = activeTab === 'citations' ? 'block' : 'none';
  citationsContent.innerHTML = `
    <div style="margin-bottom: 16px;">
      <h3 style="font-size: 16px; margin: 0 0 8px 0;">Citation Generator</h3>
      <p style="color: #64748b; font-size: 14px; margin: 0 0 16px 0;">Generate citations for your paper</p>
      
      <div style="margin-bottom: 16px;">
        <label style="display: block; font-size: 14px; margin-bottom: 6px;">Citation Style</label>
        <select style="
          width: 100%;
          padding: 8px 12px;
          border: 1px solid #e5e7eb;
          border-radius: 4px;
          font-size: 14px;
        ">
          <option value="apa">APA</option>
          <option value="mla">MLA</option>
          <option value="chicago">Chicago</option>
          <option value="ieee">IEEE</option>
        </select>
      </div>
      
      <button style="
        background-color: #4f46e5;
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
        <span class="material-icons-outlined" style="font-size: 16px;">add</span>
        Add Citation
      </button>
    </div>
    
    <div style="margin-top: 24px;">
      <h3 style="font-size: 16px; margin: 0 0 8px 0;">Recent Citations</h3>
      <p style="color: #64748b; font-size: 14px; font-style: italic;">No recent citations</p>
    </div>
  `;
  
  const writingContent = document.createElement('div');
  writingContent.className = 'scholarowl-tab-content';
  writingContent.dataset.tab = 'writing';
  writingContent.style.display = activeTab === 'writing' ? 'block' : 'none';
  writingContent.innerHTML = `
    <div style="margin-bottom: 16px;">
      <h3 style="font-size: 16px; margin: 0 0 8px 0;">Writing Assistant</h3>
      <p style="color: #64748b; font-size: 14px; margin: 0 0 16px 0;">Please <strong>copy</strong> the text you want to edit in your document before clicking a button below.</p>

      
      <div style="display: grid; grid-template-columns: 1fr; gap: 8px;">
        <button id="improveWritingBtn" style="
          background-color: #f8fafc;
          border: 1px solid #e5e7eb;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: left;
          display: flex;
          align-items: center;
          gap: 8px;
        ">
          <span class="material-icons-outlined" style="color: #4f46e5; font-size: 20px;">
            auto_fix_high
          </span>
          <div>
            <div style="font-weight: 500;">Improve Writing</div>
            <div style="font-size: 12px; color: #64748b;">Enhance clarity and style</div>
          </div>
        </button>
        
        <button id="checkGrammarBtn" style="
          background-color: #f8fafc;
          border: 1px solid #e5e7eb;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: left;
          display: flex;
          align-items: center;
          gap: 8px;
        ">
          <span class="material-icons-outlined" style="color: #4f46e5; font-size: 20px;">
            spellcheck
          </span>
          <div>
            <div style="font-weight: 500;">Check Grammar</div>
            <div style="font-size: 12px; color: #64748b;">Fix grammar and spelling</div>
          </div>
        </button>
        
        <button id="getSuggestionsBtn" style="
          background-color: #f8fafc;
          border: 1px solid #e5e7eb;
          padding: 12px;
          border-radius: 4px;
          font-size: 13px;
          cursor: pointer;
          text-align: left;
          display: flex;
          align-items: center;
          gap: 8px;
        ">
          <span class="material-icons-outlined" style="color: #4f46e5; font-size: 20px;">
            lightbulb
          </span>
          <div>
            <div style="font-weight: 500;">Get Suggestions</div>
            <div style="font-size: 12px; color: #64748b;">Ideas to improve your paper</div>
          </div>
        </button>
      </div>
    </div>
  `;

  // Output area
  const resultBox = document.createElement('div');
  resultBox.id = 'scholarowl-output-panel';
  resultBox.style.cssText = `
    background: #f8fafc;
    border: 1px solid #e5e7eb;
    padding: 16px;
    margin-top: 20px;
    border-radius: 8px;
    font-size: 12px;
    line-height: 1.6;
    font-family: Arial, Helvetica, sans-serif;
    white-space: pre-wrap;
    color: #1f2937;
    max-height: 300px;
    overflow-y: auto;
    box-shadow: inset 0 1px 3px rgba(0,0,0,0.05);
  `;
    resultBox.textContent = ''; // initial empty
    writingContent.appendChild(resultBox);
  
  
  content.appendChild(researchContent);
  content.appendChild(citationsContent);
  content.appendChild(writingContent);

  researchContent
  .querySelector('#summarize-selection-btn')
  .addEventListener('click', summarizeSection);

researchContent
  .querySelector('#ask-question-btn')
  .addEventListener('click', askQuestionSection);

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
      default:
    }

  });
  
  // Footer
  const footer = document.createElement('div');
  footer.style.cssText = `
    padding: 12px 16px;
    border-top: 1px solid #e5e7eb;
    text-align: center;
    font-size: 12px;
    color: #64748b;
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
          <div style="padding:8px;border-bottom:1px solid #e5e7eb;">
            <span 
              class="scholarowl-draggable"
              data-paper='${JSON.stringify(paperData)}'
              draggable="true"
              style="cursor:grab; font-weight:600; color:#4f46e5; text-decoration:underline;"
            >
              ${p.title}
            </span>
            <div style="font-size:12px;color:#64748b;">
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
  button.textContent = 'Schowl';
  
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
      button.textContent = 'Schowl';
      
      // Add click event
      button.addEventListener('click', () => {
        // Notify background script to open popup
        chrome.runtime.sendMessage({ action: 'openPopup' });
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
    background-color: #4f46e5;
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
      const out = document.getElementById('quick-action-result');
      out.textContent = summary;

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
      const out = document.getElementById('quick-action-result');
      out.textContent = answer;
    });
  }).catch(err => {
    console.error('ScholarOwl: clipboard read failed', err);
    showNotification('Failed to read clipboard: ' + err.message);
  });
}

function getRealPdfUrl() {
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
  
  // Add a delay to ensure the page is fully loaded
  setTimeout(() => {
    console.log('ScholarOwl: Starting to process Google Search results');
    
    // Process existing results first
    processGoogleSearchResults();
    
    // Create a mutation observer to handle dynamically loaded results
    const observer = new MutationObserver((mutations) => {
      console.log('ScholarOwl: Mutation detected on Google Search');
      processGoogleSearchResults();
    });
    
    // Start observing the search results container
    const resultsContainer = document.querySelector('#search') || 
                           document.querySelector('#rso') || 
                           document.querySelector('#center_col') ||
                           document.body;
    
    if (resultsContainer) {
      observer.observe(resultsContainer, { childList: true, subtree: true });
      console.log('ScholarOwl: Observing search results container');
    }
    
  }, 2000); // Wait 2 seconds for page to load
}

// Process Google Search results
function processGoogleSearchResults() {
  // Try multiple selectors to find search results
  const selectors = [
    '.g:not(.scholarowl-processed)',
    '.tF2Cxc:not(.scholarowl-processed)',
    '.rc:not(.scholarowl-processed)',
    'div[data-ved]:not(.scholarowl-processed)'
  ];
  
  let results = [];
  for (const selector of selectors) {
    results = document.querySelectorAll(selector);
    if (results.length > 0) {
      console.log(`ScholarOwl: Found ${results.length} results with selector: ${selector}`);
      break;
    }
  }
  
  if (results.length === 0) {
    console.log('ScholarOwl: No search results found');
    return;
  }
  
  // Process ALL results, not just the first 3
  results.forEach((result, index) => {
    console.log(`ScholarOwl: Processing result ${index + 1}`);
    
    // Only add buttons to valid web results (not knowledge panels, ads, etc.)
    if (isValidWebResult(result)) {
      addGoogleSearchButton(result);
      console.log(`ScholarOwl: Added button to result ${index + 1}`);
    }
    
    // Mark as processed to avoid duplicate buttons
    result.classList.add('scholarowl-processed');
  });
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
  
  // Find the main link in the result
  const mainLink = container.querySelector('h3 a') || 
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
  
  // Find a good place to insert the button (similar to Scholar)
  let buttonContainer = container.querySelector('.TbwUpd, .qLRx3b, .iUh30, .byrV5b, .qzEoUe');
  
  if (buttonContainer) {
    // Add the button to the existing cite/URL container
    const buttonWrapper = document.createElement('span');
    buttonWrapper.style.cssText = 'margin-left: 8px; display: inline-block;';
    buttonWrapper.appendChild(button);
    buttonContainer.appendChild(buttonWrapper);
    console.log('ScholarOwl: Added button to cite area');
  } else {
    // Fallback: create our own container like in Scholar
    const fallbackContainer = document.createElement('div');
    fallbackContainer.style.cssText = 'margin: 8px 0; padding: 4px 0;';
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
