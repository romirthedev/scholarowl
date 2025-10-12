// ScholarOwl Google Docs Popup Script

document.addEventListener('DOMContentLoaded', () => {
  console.log('ScholarOwl Docs Interface: Initializing');
  
  // Get DOM Elements
  const searchPapersBtn = document.getElementById('searchPapers');
  const analyzePaperBtn = document.getElementById('analyzePaper');
  const addCitationBtn = document.getElementById('addCitation');
  const formatBibliographyBtn = document.getElementById('formatBibliography');
  const improveTextBtn = document.getElementById('improveText');
  const generateIdeasBtn = document.getElementById('generateIdeas');
  const schyzeReviewBtn = document.getElementById('schyzeReview');
  const openDocsPanelBtn = document.getElementById('openDocsPanel');
  
  // Initialize the popup and set up event listeners
  setupEventListeners();
  
  // Setup event listeners for all buttons
  function setupEventListeners() {
    console.log('ScholarOwl Docs Interface: Setting up event listeners');
    
    // Get the current tab
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const currentTab = tabs[0];
      
      searchPapersBtn.addEventListener('click', () => {
        // Open the side panel in the docs page and show search interface
        chrome.tabs.sendMessage(currentTab.id, { action: 'openDocsInterface', tab: 'research' });
        window.close(); // Close the popup
      });
      
      analyzePaperBtn.addEventListener('click', () => {
        // Open the side panel in the docs page and show analyze interface
        chrome.tabs.sendMessage(currentTab.id, { action: 'openDocsInterface', tab: 'research' });
        window.close();
      });
      
      addCitationBtn.addEventListener('click', () => {
        // Open the side panel in the docs page and show citation interface
        chrome.tabs.sendMessage(currentTab.id, { action: 'openDocsInterface', tab: 'citations' });
        window.close();
      });
      
      formatBibliographyBtn.addEventListener('click', () => {
        // Open the side panel in the docs page and show bibliography interface
        chrome.tabs.sendMessage(currentTab.id, { action: 'openDocsInterface', tab: 'citations' });
        window.close();
      });
      
      improveTextBtn.addEventListener('click', () => {
        // Open the side panel in the docs page and show writing improvement interface
        chrome.tabs.sendMessage(currentTab.id, { action: 'openDocsInterface', tab: 'writing' });
        window.close();
      });
      
      generateIdeasBtn.addEventListener('click', () => {
        // Open the side panel in the docs page and show ideas generation interface
        chrome.tabs.sendMessage(currentTab.id, { action: 'openDocsInterface', tab: 'writing' });
        window.close();
      });
      
      schyzeReviewBtn.addEventListener('click', () => {
        // Trigger Schyze AI review directly
        chrome.tabs.sendMessage(currentTab.id, { action: 'startSchyzeReview' });
        window.close();
      });
      
      openDocsPanelBtn.addEventListener('click', () => {
        // Open the full assistant panel in Google Docs
        chrome.tabs.sendMessage(currentTab.id, { action: 'openDocsInterface' });
        window.close();
      });
    });
  }
});