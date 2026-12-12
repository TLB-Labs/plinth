// Apply the reader's preference before the stylesheet paints the page.
try {
  const theme=localStorage.getItem('plinth-docs-theme')
  if(theme==='light' || theme==='dark') document.documentElement.dataset.theme=theme
} catch { /* The system color scheme still works without storage. */ }
