// ScholarOwl Background Script

// Default Google Gemini API Key (fallback)
const DEFAULT_GEMINI_API_KEY = 'AIzaSyCuyopAL2E7F9O9KokQzSautRZz1-vPvok';

// Function to get the API key (user's key or fallback to default)
async function getGeminiApiKey() {
  try {
    const result = await chrome.storage.local.get(['userApiKey']);
    return result.userApiKey || DEFAULT_GEMINI_API_KEY;
  } catch (error) {
    console.log('Error retrieving API key from storage, using default:', error);
    return DEFAULT_GEMINI_API_KEY;
  }
}

// The base URL for API requests - dynamically set for development vs production
/*
const API_BASE_URL = (function() {
  // For local development
  if (chrome.runtime.getManifest().version_name === 'dev' || 
      chrome.runtime.getManifest().version.includes('dev')) {
    return 'http://localhost:8080/api';
  }
  // For production - use the domain from the host_permissions in manifest.json
  const allowedHosts = chrome.runtime.getManifest().host_permissions || [];
  const replitHost = allowedHosts.find(host => host.includes('replit.app'));
  
  if (replitHost) {
    // Extract the domain from the host permission URL pattern
    const hostDomain = replitHost.replace('*://', '').replace('/*', '');
    return `https://${hostDomain}/api`;
  }
  
  // Fallback to the hardcoded domain
  return 'https://e25c59d6-2ffa-4b09-b4c1-4e5cd920424a-00-jjath4ln0818.worf.replit.dev/api';
})();
*/

// Only for replit deployment
const API_BASE_URL = 'https://e25c59d6-2ffa-4b09-b4c1-4e5cd920424a-00-jjath4ln0818.worf.replit.dev/api';

// Listen for extension installation or update
chrome.runtime.onInstalled.addListener(details => {
  console.log('ScholarOwl background: Extension installed/updated');
  if (details.reason === 'install') {
    // Open the welcome page for new installations
    chrome.tabs.create({ url: 'welcome.html' });
  }
});

// Handle extension icon click
chrome.action.onClicked.addListener(async (tab) => {
  console.log('ScholarOwl background: Extension icon clicked on:', tab.url);
  
  try {
    const url = new URL(tab.url);
    
    // Set the appropriate popup based on the page
    if (url.hostname === 'docs.google.com') {
      console.log('ScholarOwl background: Opening docs interface');
      chrome.action.setPopup({ 
        tabId: tab.id, 
        popup: 'docs_interface.html' 
      });
    } else {
      console.log('ScholarOwl background: Opening default popup');
      chrome.action.setPopup({ 
        tabId: tab.id, 
        popup: 'popup.html' 
      });
    }
    
    // Open the popup after setting it
    chrome.action.openPopup();
  } catch (error) {
    console.error('ScholarOwl background: Error handling icon click:', error);
    // Fallback to default popup
    chrome.action.setPopup({ 
      tabId: tab.id, 
      popup: 'popup.html' 
    });
    chrome.action.openPopup();
  }
});

// Listen for messages from content script or popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('ScholarOwl background: Received message', message.action);
  
  switch (message.action) {
    case 'openPopup':
      // This is a request to open the popup
      console.log('ScholarOwl background: Opening popup');
      try {
        // Determine which popup to show based on the page
        if (sender.tab) {
          const url = new URL(sender.tab.url);
          
          // Set the appropriate popup for Google Docs vs Google Scholar
          if (url.hostname === 'docs.google.com') {
            chrome.action.setPopup({ 
              tabId: sender.tab.id, 
              popup: 'docs_interface.html' 
            }, () => {
              // After setting the popup, open it
              chrome.action.openPopup();
            });
          } else {
            // Default popup for Google Scholar or other pages
            chrome.action.setPopup({ 
              tabId: sender.tab.id, 
              popup: 'popup.html' 
            }, () => {
              // After setting the popup, open it
              chrome.action.openPopup();
            });
          }
        } else {
          // If no tab info, just try to open the default popup
          chrome.action.openPopup();
        }
      } catch (error) {
        console.error('ScholarOwl background: Failed to open popup', error);
        // If we can't open the popup, we'll show a notification in the content script
        if (sender.tab) {
          chrome.tabs.sendMessage(sender.tab.id, { 
            action: 'showNotification', 
            message: 'Click the ScholarOwl icon in your browser toolbar to continue'
          });
        }
      }
      break;
    
      case 'getAuthToken':
      console.log('ScholarOwl background: Getting Google OAuth token');
      try {
        chrome.identity.getAuthToken({ 
          interactive: true
        }, (token) => {
          if (chrome.runtime.lastError) {
            console.error('ScholarOwl background: Auth error:', chrome.runtime.lastError);
            console.error('ScholarOwl background: Auth error details:', JSON.stringify(chrome.runtime.lastError));
            sendResponse({ error: `Authentication failed: ${chrome.runtime.lastError.message || 'Unknown error'}` });
          } else if (!token) {
            console.error('ScholarOwl background: No token received');
            sendResponse({ error: 'No authentication token received' });
          } else {
            console.log('ScholarOwl background: Auth token obtained successfully');
            sendResponse({ token: token });
          }
        });
      } catch (error) {
        console.error('ScholarOwl background: Exception during auth:', error);
        sendResponse({ error: `Authentication exception: ${error.message}` });
      }
      return true; // Keep message channel open for async response
      
    case 'fileId':
      // Handle automatic fileId extraction from Google Docs
      console.log('ScholarOwl background: Received fileId from content script:', message.fileId);
      if (message.fileId) {
        const fileId = message.fileId;
        // Get auth token and call Docs API
        chrome.identity.getAuthToken({ interactive: true }, token => {
          if (chrome.runtime.lastError) {
            console.error('ScholarOwl background: Auth error for fileId:', chrome.runtime.lastError);
            return;
          }
          
          // Call Google Docs API to get document data
          fetch(`https://docs.googleapis.com/v1/documents/${fileId}`, {
            headers: { Authorization: "Bearer " + token }
          })
          .then(res => {
            if (!res.ok) {
              throw new Error(`HTTP ${res.status}: ${res.statusText}`);
            }
            return res.json();
          })
          .then(document => {
            console.log('ScholarOwl background: Doc data retrieved successfully:', document.title);
            
            // Extract text content using simplified approach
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
            
            // Store simplified document data for later use
            chrome.storage.local.set({ 
              currentDocument: {
                fileId: fileId,
                title: document.title,
                text: fullText.trim(),
                timestamp: Date.now()
              }
            });
            console.log('ScholarOwl background: Extracted text length:', fullText.length);
          })
          .catch(err => {
            console.error('ScholarOwl background: Error fetching document:', err);
          });
        });
      }
      break;
      
    case 'generateAIReview':
      console.log('ScholarOwl background: Generating AI review');
      generateAIReview(message.text, message.prompt || '', message.audience || '')
        .then(review => {
          sendResponse({ review: review });
        })
        .catch(error => {
          console.error('ScholarOwl background: AI review error:', error);
          sendResponse({ error: error.message });
        });
      return true; // Keep message channel open for async response
      
    case 'generateCitation':
      console.log('ScholarOwl background: Generating citation from request');
        generateCitation(message.data)
          .then(result => {
            sendResponse({ 
              apa: result.apa, 
              mla: result.mla, 
              chicago: result.chicago, 
              ieee: result.ieee 
            });
          })
          .catch(err => {
            console.error('ScholarOwl background: Citation generation failed', err);
            sendResponse({ error: err.message });
          });
        return true;
            

      default:
        console.warn('ScholarOwl background: Unknown message action', message.action);
    
      case 'getPaperInfo':
      // Check if we have stored paper info
      chrome.storage.local.get(['currentPaper'], (result) => {
        if (result.currentPaper) {
          console.log('ScholarOwl background: Found stored paper info');
          sendResponse({ paper: result.currentPaper });
        } else {
          console.log('ScholarOwl background: No stored paper info, asking content script');
          // If no stored paper, try to get it from the content script
          if (sender.tab) {
            chrome.tabs.sendMessage(sender.tab.id, { action: 'getPaperInfo' }, (response) => {
              sendResponse(response);
            });
          } else {
            sendResponse({ paper: null });
          }
        }
      });
      return true; // Keep the message channel open for the async response
    
    case 'extractPdfText':
      console.log('ScholarOwl background: Extracting PDF text');
      extractPdfText(message.pdfUrl)
        .then(result => {
          console.log('ScholarOwl background: PDF text extracted');
          sendResponse(result);
        })
        .catch(error => {
          console.error('ScholarOwl background: PDF text extraction error', error);
          sendResponse({ error: error.message });
        });
      return true; // Keep the message channel open for the async response

    case 'summarizePaper':
      // Handle paper summarization
      console.log('ScholarOwl background: Summarizing paper');
      summarizePaper(message.data)
        .then(result => {
          console.log('ScholarOwl background: Summary generated');
          sendResponse(result);
        })
        .catch(error => {
          console.error('ScholarOwl background: Summary error', error);
          sendResponse({ error: error.message });
        });
      return true; // Keep the message channel open for the async response
      
    case 'askQuestion':
      // Handle AI assistant questions
      console.log('ScholarOwl background: Processing question');
      askQuestion(message.data.question, message.data.context)
        .then(result => {
          console.log('ScholarOwl background: Question answered');
          sendResponse(result);
        })
        .catch(error => {
          console.error('ScholarOwl background: Question error', error);
          sendResponse({ error: error.message });
        });
      return true; // Keep the message channel open for the async response
      
    case 'clearCurrentPaper':
      // Clear the stored paper info
      console.log('ScholarOwl background: Clearing current paper');
      chrome.storage.local.remove(['currentPaper'], () => {
        sendResponse({ success: true });
      });
      return true; // Keep the message channel open for the async response

    case 'SEARCH_PAPERS':
        (async () => {
          try {
            const url = `https://api.semanticscholar.org/graph/v1/paper/search`
                      + `?query=${encodeURIComponent(message.query)}`
                      + `&limit=10`
                      + `&fields=paperId,title,authors,year`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            // data.data is an array of papers
            sendResponse({ papers: data.data });
          } catch (err) {
            console.error('Search error:', err);
            sendResponse({ error: err.message });
          }
        })();
        return true;  // keep message channel open

    case 'writingTask':
      // Handle writing task in Google Docs
      console.log('background: writingTask received', message.task);
      improveWriting(message.task, message.text)
        .then(res => sendResponse({ result: res }))
        .catch(error => sendResponse({ error: error.message }));
      return true; // Keep the message channel open for the async response
    
    /*
    case 'getDocsSelection':
      chrome.tabs.sendMessage(
        sender.tab.id,
        { action: 'getDocsSelection' },
        sendResponse
      );
      return true; // Keep the message channel open for the async response
    */
  }
});

// Summarize a paper
async function summarizePaper(paperData) {
  try {
    const { id, text } = paperData;
    
    if (!id || !text) {
      console.error('ScholarOwl background: Missing paper data', paperData);
      throw new Error('Missing required paper information');
    }
    
    console.log(`ScholarOwl background: Summarizing paper ID ${id}, text length: ${text.length}`);
    
    // Check storage first to see if we already have a summary
    const storedData = await chrome.storage.local.get(['summaries']);
    const summaries = storedData.summaries || {};
    
     if (summaries[id]) {
      console.log('ScholarOwl background: Found cached summary for paper');
      return summaries[id];
     }
    
    console.log('ScholarOwl background: Using entire text as summary');
    const shortSummary = await generateSummaryWithLlama(text);
    const keyPoints = await extractKeyPoints(text);
    
    // now we let all the text as "shortSummary"
    const summaryData = {
      paperId: id,
      shortSummary, 
      offline: true,
      keyPoints: keyPoints,
    };

    // local storage
    summaries[id] = summaryData;
    await chrome.storage.local.set({ summaries });

    return summaryData;
    
    
  } catch (error) {
    console.error('ScholarOwl background: Error summarizing paper:', error);
    
    // Fallback to a simple summary extraction
    console.log('ScholarOwl background: Using fallback summary generator');
    const simpleSummary = {
      paperId: paperData.id,
      shortSummary: extractSummary(paperData.text),
      keyPoints: await extractKeyPoints(paperData.text),
      offline: true // Flag to indicate this is a fallback
    };
    
    return simpleSummary;
  }
}

// Generate a citation for a paper
async function generateCitation(paperData) {
  try {
    if (!paperData || !paperData.id) {
      console.error('ScholarOwl background: Missing paper data for citation', paperData);
      throw new Error('Missing required paper information');
    }
    
    console.log(`ScholarOwl background: Generating citation for paper ID ${paperData.id}`);
    
    // Check storage first to see if we already have citations
    const storedData = await chrome.storage.local.get(['citations']);
    const citations = storedData.citations || {};
    
    /* if (citations[paperData.id]) {
      console.log('ScholarOwl background: Found cached citation');
      return citations[paperData.id];
    }
    */
    console.log(`ScholarOwl background: Calling API at ${API_BASE_URL}/citations/generate`);
    
    // Set up request with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);
    
    try {
      // Make API request to your backend
      const response = await fetch(`${API_BASE_URL}/citations/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(paperData),
        signal: controller.signal
      });
      
      // Clear the timeout
      clearTimeout(timeoutId);
      
      console.log('ScholarOwl background: Citation API response status:', response.status);
      
      if (!response.ok) {
        let errorMessage = 'Failed to generate citation';
        try {
          const errorData = await response.json();
          errorMessage = errorData.message || errorMessage;
        } catch (e) {
          // If can't parse as JSON, use status text
          errorMessage = `Server error: ${response.statusText}`;
        }
        throw new Error(errorMessage);
      }
      
      const citationData = await response.json();
      console.log('ScholarOwl background: Citation generated successfully');
      
      // Store in local storage for future use
      citations[paperData.id] = citationData;
      await chrome.storage.local.set({ citations });
      console.log(citationData)
      return citationData;
    } catch (fetchError) {
      // Handle abort/timeout specifically
      if (fetchError.name === 'AbortError') {
        throw new Error('API request timed out. Please try again later.');
      }
      throw fetchError; // Re-throw other errors
    }
  } catch (error) {
    console.error('ScholarOwl background: Error generating citation:', error);
    
    // Fallback to a simple citation generator
    console.log('ScholarOwl background: Using fallback citation generator');
    return {
      id: generateId(),
      paperId: paperData.id,
      apa: formatAPACitation(paperData),
      mla: formatMLACitation(paperData),
      chicago: formatChicagoCitation(paperData),
      ieee: formatIEEECitation(paperData),
      offline: true // Flag to indicate this is a fallback
    };
  }
}

// Ask a question about a paper
async function askQuestion(question, context) {
  console.log('ScholarOwl background: Using Gemini API');

  let ctx = context || '';
  if (ctx.length > 10000) {
    const head = ctx.slice(0, 5000);
    const tail = ctx.slice(-5000);
    ctx = head + '\n...\n' + tail;
    console.log(`[ScholarOwl] ✂ Trimmed context to ${ctx.length} chars (head + tail)`);
  }
  console.log('[ScholarOwl] Context head preview:\n',
              ctx.slice(0, 500));                
  console.log('[ScholarOwl] Context tail preview:\n',
              ctx.slice(-500));

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  const prompt = `
You are ScholarOwl, an academic assistant.

You are given a research article ("Context") and a "Question" from a user.

1. If the Context includes enough information to answer, do so clearly.
   - You may use inferred conclusions if no explicit section is marked.
   - If you find a likely summary/conclusion section, use it.

2. If the Context truly lacks relevant information:
   - You may still answer using general academic knowledge.
   - In this case, begin your reply with:
     "Note: This information is not found in the article."
     <add a line break>
     <your answer here>

Restrictions:   
- Use plain text only (no Markdown or smart quotes).  
- Separate the note and the answer with a newline.  
- Keep answers concise and factually correct.

Context: ${ctx}

Question: ${question}
  `;

  try {
    const requestBody = {
      contents: [{
        parts: [{
          text: prompt
        }]
      }]
    };

    const apiKey = await getGeminiApiKey();
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      signal: controller.signal,
      body: JSON.stringify(requestBody)
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err?.error?.message || 'Gemini API failed');
    }

    const result = await response.json();
    const raw = result.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    
    console.log(raw);
    return raw;

  } catch (error) {
    clearTimeout(timeoutId);
    console.error('Gemini error:', error);
    return { answer: 'Sorry, the AI service is currently unavailable.', offline: true };
  }
}


// Helper function to generate a unique ID
function generateId() {
  return 'id-' + Math.random().toString(36).substring(2, 15);
}

// Helper function to extract a simple summary from text
function extractSummary(text) {
  if (!text || text.length < 50) {
    return 'Not enough text to generate a summary.';
  }
  
  // For fallback, just use the first paragraph or 200 characters
  const firstParagraph = text.split('\n\n')[0].trim();
  if (firstParagraph.length > 200) {
    return firstParagraph.substring(0, 197) + '...';
  }
  return firstParagraph;
}

// Helper function to extract simple key points
async function extractKeyPoints(text) {
  const maxPoints = 5;
  if (!text || text.length < 100) {
    return [{ 
      icon: 'science',
      iconColor: 'primary',
      text: 'Not enough text to generate key points.' 
    }];
  }

  const snippet = text.slice(0, 4000);
  
  try {
    const requestBody = {
      contents: [{
        parts: [{
          text: `Here is an academic article:\n\n${snippet}\n\nPlease extract the top ${maxPoints} key points from this text. Return each point as a bullet starting with "- " on a new line. Focus on the main findings, methodology, and conclusions.`
        }]
      }]
    };

    const apiKey = await getGeminiApiKey();
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      throw new Error(`API error ${response.status}`);
    }

    const data = await response.json();

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const lines = rawText.trim().split(/\r?\n/);
    const bulletLines = lines.filter(line => /^\s*[-–•]\s*/.test(line));
    const cleaned = bulletLines.map(line => line.replace(/^\s*[-–•]\s*/, "").replace(/\*\*/g, "").trim());
    const nonempty = cleaned.filter(line => line.length > 0);
    const sliced = nonempty.slice(0, maxPoints);

    const points = sliced.map(point => ({
      icon: 'science',
      iconColor: 'primary',
      text: point
    }));
    
    if (points.length === 0) {
      return [{
        icon: 'science',
        iconColor: 'primary',
        text: 'No key points could be extracted from the text.'
      }];
    }

    return points;
  } catch (err) {
    console.error('extractKeyPoints error:', err);
    return [{
      icon: 'science',
      iconColor: 'primary',
      text: 'Unable to extract key points at this time.'
    }];
  }
}

// Helper: summarize via Llama (grow)
async function generateSummaryWithLlama(text) {
  if (!text || text.length < 100) {
    return 'Not enough content to summarize.';
  }

  const snippet = text.slice(0, 4000);  // 4000-char context
  console.log('[Gemini] Sending summary request…');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30_000);

  try {
    const requestBody = {
      contents: [{
        parts: [{
          text: `Please provide a clear, concise summary of this academic text in exactly 3-5 complete sentences. Focus only on the main findings, key concepts, and conclusions that are explicitly stated in the text. Do not use placeholders or indicate missing information - work with what is provided:\n\n${snippet}`
        }]
      }]
    };

    console.log('[Gemini] Request body:', JSON.stringify(requestBody, null, 2));

    const apiKey = await getGeminiApiKey();
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      signal: controller.signal,
      body: JSON.stringify(requestBody)
    });

    clearTimeout(timeoutId);

    // Check for non-200 response
    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Gemini] Error response:', errorText);
      const msg = `Summary API error HTTP ${response.status}: ${errorText}`;
      console.warn('[Gemini] ' + msg);
      throw new Error(msg);
    }

    const result = await response.json();
    console.log('[Gemini] Raw result =>', result);

    // Check for API errors
    if (result.error) {
      const msg = result.error.message || JSON.stringify(result.error);
      throw new Error('Gemini API error: ' + msg);
    }

    // Extract summary from Gemini response
    const summary = result.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    
    if (!summary) {
      throw new Error('Gemini returned an unexpected payload.');
    }

    return summary;

  } catch (err) {
    clearTimeout(timeoutId);
    console.error('[Gemini] generateSummary error:', err);
    return 'Failed to generate summary using AI.';
  }
}


// Format a paper citation in APA style
function formatAPACitation(paper) {
  const { authors, title, year, venue } = paper;
  return `${authors}. (${year}). ${title}. ${venue}.`;
}

// Format a paper citation in MLA style
function formatMLACitation(paper) {
  const { authors, title, venue, year } = paper;
  return `${authors}. "${title}." ${venue}, ${year}.`;
}

// Format a paper citation in Chicago style
function formatChicagoCitation(paper) {
  const { authors, title, venue, year } = paper;
  return `${authors}. "${title}." ${venue} (${year}).`;
}

// Format a paper citation in IEEE style
function formatIEEECitation(paper) {
  const { authors, title, venue, year } = paper;
  return `${authors}, "${title}," ${venue}, ${year}.`;
}

// Extract text from PDF
async function extractPdfText(pdfUrl) {
  if (!pdfUrl || typeof pdfUrl !== 'string' || !pdfUrl.startsWith('http')) {
    return { error: 'Invalid PDF url' };
  }

  // Try backend with URL 
  try {
    const res = await fetch(`${API_BASE_URL}/extract_pdf_text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pdfUrl })
    });
    return await res.json();  
  } catch (e) {
    console.warn('extract_pdf_text threw:', e.message);
  }

  // Fallback: browser downloads PDF 
  try {
    const direct = await fetch(pdfUrl, {
      headers: {
        // Many servers allow with normal UA + Referer
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
          '(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        Referer: new URL(pdfUrl).origin
      }
    });

    if (!direct.ok) {
      return { error: `PDF server returned HTTP ${direct.status}` };
    }

    // Read as ArrayBuffer → Base64
    const buffer = await direct.arrayBuffer();
    const base64  = btoa(String.fromCharCode(...new Uint8Array(buffer)));

    // ---------- 2-A)  Send raw bytes back to backend ----------
    const filename = (pdfUrl && typeof pdfUrl === 'string') ? pdfUrl.split('/').pop() : 'document.pdf';
    const rawRes = await fetch(`${API_BASE_URL}/extract_pdf_raw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename, b64: base64 })
    });

    if (!rawRes.ok) {
      return { error: `Raw-API HTTP ${rawRes.status}` };
    }
    const rawData = await rawRes.json();           // { text }
    if (rawData?.text) return { text: rawData.text };

    return { error: 'Backend returned no text' };
  } catch (err) {
    console.error('Direct fetch + raw post failed:', err);
    return { error: err.message };
  }
}


async function improveWriting(task, text) {
  const prompts = {
    improve: `You are an academic writing assistant. Revise the given text to improve clarity, flow, and style.
              Return your response in the following format:
              [Revised Version]
              <Your revised version here>
              [What Changed]
              Provide a detailed explanation of what you changed and why you made those specific improvements. Use plain English without formatting or symbols.`,
    grammar: `You are a proofreader. Fix all grammar and spelling errors in the text. Return the exact same content but with corrected grammar and spelling.
              Return your response in the following format:
              [Corrected Version]
              <Your corrected version here>
              [Grammar Fixes]
              List every grammar and spelling error you fixed. Use clear, plain English without formatting or symbols.`,
    suggest: `You are a writing coach. Analyze the text and provide individual suggestions for improvement. Focus on specific places that could be enhanced rather than rewriting the text. Mention individual suggestions and areas of improvement. Be concise and clear. Do not include emojis or bold symbols.`
  };

  const systemPrompt = prompts[task] || prompts.improve;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  try {
    const requestBody = {
      contents: [{
        parts: [{
          text: `${systemPrompt}\n\nHere is the text to revise:\n\n${text}`
        }]
      }]
    };

    const apiKey = await getGeminiApiKey();
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      signal: controller.signal,
      body: JSON.stringify(requestBody)
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err?.error?.message || 'AI request failed');
    }

    const result = await response.json();
    return result.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from AI';
  } catch (error) {
    clearTimeout(timeoutId);
    console.error('improveWriting error:', error.message);
    return `Error: ${error.message}`;
  }
}

// Generate AI review for Schyze
async function generateAIReview(documentText, prompt = '', audience = '') {
  console.log('ScholarOwl background: Generating AI review for document');
  
  const apiKey = await getGeminiApiKey();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000); // 60 second timeout for longer documents
  
  try {
    // Build context-aware system prompt
    let contextInfo = '';
    if (prompt) {
      contextInfo += `\n\nESSAY PROMPT/ASSIGNMENT: ${prompt}`;
    }
    if (audience) {
      contextInfo += `\n\nTARGET AUDIENCE: ${audience}`;
    }
    if (contextInfo) {
      contextInfo += '\n\nPlease consider this context when providing your review and suggestions.';
    }
    
    const systemPrompt = `You are an expert document reviewer providing thorough, constructive feedback. Analyze the following document and provide:

1. A brief overall summary of your review
2. Specific comments with detailed feedback
3. Ensure for sentences that really only need grammatical feedback, you just provide that rather than feedback on the idea, if not needed. 

CATEGORIZATION RULES:
- **Grammar type**: Use ONLY for simple grammar errors, spelling mistakes, or basic word replacements that have a clear, single correct answer. Always provide exact replacement text.
- **Clarity type**: Use for confusing sentences, unclear phrasing, or ambiguous statements that need user thinking to improve.
- **Structure type**: Use for organizational issues, paragraph flow, transitions, or document structure problems.
- **Content type**: Use for missing information, weak arguments, insufficient evidence, or content gaps.
- **Style type**: Use for tone, voice, word choice, or stylistic improvements that require user judgment.

Provide your response in this exact JSON format:
{
  "summary": "Brief overall assessment of the document",
  "comments": [
    {
      "text": "exact text excerpt from document",
      "feedback": "detailed constructive suggestion for improvement",
      "type": "Grammar|Clarity|Structure|Content|Style",
      "replacement": "exact replacement text (ONLY for Grammar type comments)"
    }
  ],
  "revisedDraft": "A fully revised and improved version of the document, incorporating all suggestions and feedback."
}

IMPORTANT:
- For Grammar comments: Always include "replacement" field with corrected text
- For all other types: Omit "replacement" field and provide detailed "feedback" explaining what needs improvement and why
- Provide as many comments as needed for thorough review
- Ensure to fix ALL grammer errors, while also providing good ideas for how to improve the essay and turn it into something great
- Be specific and actionable in your feedback
- Focus on the most impactful improvements
- The revisedDraft should be a complete, polished version of the original document, reflecting all improvements suggested in the comments.
- Do NOT include any comments or explanations within the revisedDraft itself. It should be pure, revised text.
- Ensure the revisedDraft is a single string, even if it contains multiple paragraphs.`;
    
    const requestBody = {
      contents: [{
        parts: [{
          text: `${systemPrompt}${contextInfo}\n\nDocument to review:\n\n${documentText}`
        }]
      }]
    };
    
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });
    
    if (!response.ok) {
      throw new Error(`Gemini API error: ${response.status} ${response.statusText}`);
    }
    
    const data = await response.json();
    
    if (!data.candidates || !data.candidates[0] || !data.candidates[0].content) {
      throw new Error('Invalid response from Gemini API');
    }
    
    let reviewText = data.candidates[0].content.parts[0].text;
    
    // Clean up the response text - remove markdown code blocks if present
    reviewText = reviewText.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
    
    console.log('ScholarOwl background: Raw AI review response:', reviewText);
    
    // Parse JSON response
    try {
      const review = JSON.parse(reviewText);
      
      // Validate the response structure
      if (!review.summary || !Array.isArray(review.comments)) {
        throw new Error('Invalid review format');
      }
      
      return review;
    } catch (parseError) {
      console.error('ScholarOwl background: Error parsing AI review JSON:', parseError);
      console.error('ScholarOwl background: Problematic text:', reviewText);
      
      // Fallback: create a simple review structure
      return {
        summary: "AI review completed with formatting issues. Please check the document for general improvements.",
        comments: [{
          text: documentText.substring(0, 100) + "...",
          feedback: "The document has been reviewed. Consider checking for clarity, grammar, and structure improvements.",
          type: "General"
        }]
      };
    }
    
  } catch (error) {
    console.error('ScholarOwl background: Error generating AI review:', error);
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
