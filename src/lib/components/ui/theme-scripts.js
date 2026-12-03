// Inline theme scripts run before first paint. svelte.config.js hashes these exact bodies
// into the CSP, so keep dynamic values in data attributes and never interpolate them here.

export const workspaceThemeScript =
  '(function(){var r=document.documentElement;try{var t=localStorage.getItem("theme"),h=localStorage.getItem("color-hue"),f=localStorage.getItem("font-size"),b=localStorage.getItem("workspace-backdrop-strength");if(["system","light","dark"].includes(t))r.dataset.theme=t;if(h!==null&&Number.isFinite(Number(h)))r.style.setProperty("--palette-hue",Number(h));if(["small","normal","large"].includes(f))r.dataset.fontSize=f;if(["vivid","soft","minimal"].includes(b))r.dataset.workspaceBackdrop=b;}catch(e){}})();';

export const publicThemeScript =
  '(function(){var r=document.documentElement,s=document.currentScript;try{var p=JSON.parse(s.dataset.publicTheme);r.dataset.color=p.accent;r.dataset.theme=p.mode;r.style.setProperty("--palette-hue",p.hue);}catch(e){}try{var t=localStorage.getItem("theme"),h=localStorage.getItem("color-hue");if(["system","light","dark"].includes(t))r.dataset.theme=t;if(h!==null&&Number.isFinite(Number(h)))r.style.setProperty("--palette-hue",Number(h));}catch(e){}})();';
