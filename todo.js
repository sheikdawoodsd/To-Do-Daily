"use strict";

// Daily Reset: each user's completed tasks clear at the start of a new local calendar day.
const $ = id => document.getElementById(id);
// A "day" in this app starts at 4 AM local time, so ticks reset and one-day tasks clear at 4 AM, not midnight.
const DAY_START_HOUR = 4;
function appNow() { return new Date(Date.now() - DAY_START_HOUR * 3600000); }
const ALARM_SVG = '<svg class="alarm-svg" viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2"/><path d="M4.5 5.5 7.5 3M19.5 5.5 16.5 3"/></svg>';
const THEME_KEY = "todoDaily_lastTheme";
const THEMES = ["black-red", "white-blue", "black-purple", "pink-blue", "peach-coral", "mint-teal"];

function getSessionEmail() {
    return localStorage.getItem("todoDaily_session") ||
        sessionStorage.getItem("todoDaily_session") || "";
}
function getAccounts() {
    try {
        const data = JSON.parse(localStorage.getItem("todoDaily_accounts") || "{}");
        return data && typeof data === "object" && !Array.isArray(data) ? data : {};
    } catch { return {}; }
}
function setAccounts(data) {
    localStorage.setItem("todoDaily_accounts", JSON.stringify(data));
}
function getThemeForUser(userEmail) {
    const saved = localStorage.getItem(`todoDaily_theme_${userEmail}`);
    return THEMES.includes(saved) ? saved : (THEMES.includes(localStorage.getItem(THEME_KEY)) ? localStorage.getItem(THEME_KEY) : "black-red");
}

const email = getSessionEmail();
let accounts = getAccounts();
let account = accounts[email];

if (!email || !account || !account.verified || !account.profileComplete) {
    window.location.replace("index.html");
} else {
    initializeDashboard(account);
}

function initializeDashboard(initialAccount) {
    let account = initialAccount;
    let username = normalizeName(account.username || "User");
    // My Tasks Boxes: the selected list is isolated by user and list/day.
    const dailyStorageKey = `todoDaily_tasks_${email}`;
    const weekTasksKey = `todoDaily_weekTasks_${email}`;
    const selectedViewKey = `todoDaily_selectedTaskView_${email}`;
    const selectedDayKey = `todoDaily_selectedTaskDay_${email}`;
    let selectedView = localStorage.getItem(selectedViewKey) || "daily";
    if (!['daily','weekdays','weekend'].includes(selectedView)) selectedView = 'daily';
    const dayIds = ['mon','tue','wed','thu','fri','sat','sun'];
    const dayNames = {mon:'Monday',tue:'Tuesday',wed:'Wednesday',thu:'Thursday',fri:'Friday',sat:'Saturday',sun:'Sunday'};
    let todayId = ['sun','mon','tue','wed','thu','fri','sat'][appNow().getDay()];
    let selectedDay = localStorage.getItem(selectedDayKey) || (selectedView === 'weekend' ? (['sat','sun'].includes(todayId)?todayId:'sat') : (['sat','sun'].includes(todayId)?'mon':todayId));
    if (!dayIds.includes(selectedDay)) selectedDay = 'mon';
    if (selectedView === 'weekdays' && !dayIds.slice(0,5).includes(selectedDay)) selectedDay = ['mon','tue','wed','thu','fri'].includes(todayId) ? todayId : 'mon';
    if (selectedView === 'weekend' && !dayIds.slice(5).includes(selectedDay)) selectedDay = ['sat','sun'].includes(todayId) ? todayId : 'sat';
    let storageKey = dailyStorageKey;
    const weeklyKey = `todoDaily_weekly_${email}`;
    const dailyLogKey = `todoDaily_dailyLog_${email}`;
    const missedKey = `todoDaily_missed_${email}`;
    const chatKey = `todoDaily_chat_${email}`;
    const chatStateKey = `todoDaily_chatState_${email}`;
    const resetUndoSnapshotKey = `todoDaily_dailyResetUndo_${email}`;
    let dailyResetUndoSnapshot = null;
    let resetUndoTimer = null;
    const userThemeKey = `todoDaily_theme_${email}`;
    const photoKey = `todoDaily_photo_${email}`;
    const weeklyChartKey = `todoDaily_weeklyChart_${email}`;
    const dailyChartKey = `todoDaily_dailyChart_${email}`;
    let tasks = [];
    let filter = "all";
    let toastTimer;
    let toastVersion = 0;
    let lastFocusedElement = null;
    let modalAction = null;
    let modalReturnToPanel = false;

    // Praise Messages: a varied opener pool; task names are rendered as text, never HTML.
    const praiseOpeners = ["Great job", "Amazing work", "Well done", "Fantastic", "Brilliant", "Superb effort", "Outstanding", "Excellent", "Nailed it", "Impressive", "You're on fire", "Keep it up", "Proud of you", "Way to go", "Splendid", "Wonderful", "Incredible", "Beautifully done"];
    let lastPraise = -1;
    const praiseStyles = [
        (opener, name, task) => `${opener}, ${name}! You have completed the task “${task}”.`,
        (opener, name, task) => `${opener}, ${name}! “${task}” is done.`,
        (opener, name, task) => `${opener}, ${name}! You just finished “${task}”.`
    ];

    const addWrap = document.createElement("div");
    addWrap.className = "add-task-wrap";
    addWrap.innerHTML = `
        <form id="taskForm" class="add-task-form">
            <span class="add-input-icon" aria-hidden="true">＋</span>
            <input id="taskInput" type="text" maxlength="200" placeholder="What needs to get done?" aria-label="New task" autocomplete="off">
            <button class="btn btn-outline task-time-toggle" id="taskTimeToggle" type="button" aria-expanded="false">${ALARM_SVG} Set time</button>
            <button class="btn btn-primary add-task-btn" type="submit">＋ Add Task</button>
        </form>
        <div class="task-time-options" id="taskTimeOptions" hidden><label><span>Hour</span><input id="taskHour" class="time-num" data-time="hour" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="Task reminder hour"></label><label><span>Minute</span><input id="taskMinute" class="time-num" data-time="minute" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="Task reminder minute"></label><label><span>AM/PM</span><select id="taskAmPm" aria-label="Task reminder AM or PM"><option>AM</option><option>PM</option></select></label><small id="taskTomorrowNote" class="panel-subtitle"></small></div>
        <p id="taskError" class="field-error" role="alert"></p>`;
    const panel = document.querySelector(".task-panel");
    const taskListElement = $("taskList");
    const taskForm = addWrap.querySelector("#taskForm");
    const taskInput = addWrap.querySelector("#taskInput");
    const taskError = addWrap.querySelector("#taskError");
    const toolbar = panel.querySelector(".task-toolbar");
    const progressSection = panel.querySelector(".progress-section");
    panel.insertBefore(addWrap, toolbar);

    // Themes
    function applyTheme(theme, persist = true) {
        if (!THEMES.includes(theme)) theme = "black-red";
        document.documentElement.dataset.theme = theme;
        if (persist) {
            localStorage.setItem(userThemeKey, theme);
            localStorage.setItem(THEME_KEY, theme);
        }
        document.querySelectorAll("[data-theme-choice]").forEach(button => {
            const selected = button.dataset.themeChoice === theme;
            button.classList.toggle("selected", selected);
            button.setAttribute("aria-pressed", String(selected));
        });
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = ["white-blue", "pink-blue", "peach-coral", "mint-teal"].includes(theme) ? ({"white-blue":"#ffffff","pink-blue":"#ffd6ec","peach-coral":"#fff2e8","mint-teal":"#d8f8e8"}[theme]) : (theme === "black-purple" ? "#0b0910" : "#0a0a0a");
    }
    applyTheme(getThemeForUser(email), false);
    document.querySelectorAll("[data-theme-choice]").forEach(button => {
        button.addEventListener("click", () => applyTheme(button.dataset.themeChoice));
    });

    // Shared identity updates
    function updateIdentity() {
        username = normalizeName(account.username || "User");
        $("navUsername").textContent = username;
        $("profileDisplayName").textContent = username;
        renderProfilePhoto();
        $("profileDisplayEmail").textContent = email;
        const hour = new Date().getHours();
        const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
        $("greeting").replaceChildren(
            document.createTextNode(`${greeting}, ${username}`),
            Object.assign(document.createElement("span"), { className: "accent", textContent: "." })
        );
    }
    function normalizeName(value) {
        return String(value || "").trim().replace(/\s+/g, " ");
    }
    function activeListKey() { return selectedView === 'daily' ? dailyStorageKey : `${weekTasksKey}_${selectedDay}`; }
    function readTaskArray(key) { try { const v=JSON.parse(localStorage.getItem(key)||'[]'); return Array.isArray(v)?v.filter(t=>t&&typeof t.id==='string'&&typeof t.text==='string'&&typeof t.completed==='boolean'):[]; } catch { return []; } }
    function allSavedTasks() { return [dailyStorageKey, ...dayIds.map(d=>`${weekTasksKey}_${d}`)].flatMap(readTaskArray); }
    function dayShortName(id) { return ({mon:'Mon',tue:'Tue',wed:'Wed',thu:'Thu',fri:'Fri',sat:'Sat',sun:'Sun'})[id] || id; }
    function renderTaskViewSelectors() {
        document.querySelectorAll('[data-task-view]').forEach(btn=>{const on=btn.dataset.taskView===selectedView;btn.classList.toggle('selected',on);btn.setAttribute('aria-pressed',String(on));});
        $('weekdaySelector').hidden = selectedView !== 'weekdays'; $('weekendSelector').hidden = selectedView !== 'weekend'; $('selectedDaySummary').hidden = selectedView === 'daily'; const dailyTaskBoxEl = $('dailyTaskBox'); if (dailyTaskBoxEl) dailyTaskBoxEl.hidden = selectedView !== 'daily';
        const makeButtons=(ids)=>ids.map(id=>`<button type="button" class="task-day-button ${id===selectedDay?'selected':''} ${id===todayId?'is-today':''}" data-task-day="${id}" aria-label="Show ${dayNames[id]} tasks" aria-pressed="${id===selectedDay}">${dayShortName(id)}${id===todayId?'<i aria-hidden="true"></i>':''}</button>`).join('');
        $('weekdaySelector').innerHTML=makeButtons(dayIds.slice(0,5)); $('weekendSelector').innerHTML=makeButtons(dayIds.slice(5));
        document.querySelectorAll('[data-task-day]').forEach(btn=>btn.addEventListener('click',()=>{selectedDay=btn.dataset.taskDay;localStorage.setItem(selectedDayKey,selectedDay);switchTaskList();}));
    }
    function switchTaskList() { storageKey=activeListKey(); loadTasks(); filter='all'; renderTaskViewSelectors(); resetForNewDay(false); renderTasks(); }
    document.querySelectorAll('[data-task-view]').forEach(btn=>btn.addEventListener('click',()=>{selectedView=btn.dataset.taskView;localStorage.setItem(selectedViewKey,selectedView);if(selectedView==='weekdays'&&!['mon','tue','wed','thu','fri'].includes(selectedDay))selectedDay='mon';if(selectedView==='weekend'&&!['sat','sun'].includes(selectedDay))selectedDay=['sat','sun'].includes(todayId)?todayId:'sat';localStorage.setItem(selectedDayKey,selectedDay);switchTaskList();}));
    renderTaskViewSelectors();
    function validName(value) {
        return value.length >= 3 && value.length <= 20 && /^[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/.test(value);
    }
    // Profile Photo: gallery images, illustrated people avatars, motivation cards, and default.
    const builtInAvatars = [
        {name:"Alex",gender:"men",skin:"#f0c6a5",hair:"#2b211b",shirt:"#2563eb",style:"short",beard:false,glasses:false},
        {name:"Marcus",gender:"men",skin:"#9b6043",hair:"#171717",shirt:"#16a085",style:"curly",beard:true,glasses:false},
        {name:"Noah",gender:"men",skin:"#e6b48d",hair:"#754c24",shirt:"#f97316",style:"bald",beard:false,glasses:true},
        {name:"David",gender:"men",skin:"#6d422e",hair:"#171717",shirt:"#7c3aed",style:"fade",beard:true,glasses:true},
        {name:"Ethan",gender:"men",skin:"#f4d0b1",hair:"#b66a35",shirt:"#0f766e",style:"side",beard:false,glasses:false},
        {name:"Ravi",gender:"men",skin:"#c88c63",hair:"#21180f",shirt:"#dc2626",style:"wavy",beard:true,glasses:false},
        {name:"Mia",gender:"women",skin:"#f1c6a5",hair:"#4b241b",shirt:"#ec4899",style:"long",beard:false,glasses:false},
        {name:"Zara",gender:"women",skin:"#8f553d",hair:"#171717",shirt:"#8b5cf6",style:"bun",beard:false,glasses:true},
        {name:"Ava",gender:"women",skin:"#e8b18b",hair:"#b45309",shirt:"#0ea5e9",style:"ponytail",beard:false,glasses:false},
        {name:"Lina",gender:"women",skin:"#f5d3b7",hair:"#5a3526",shirt:"#14b8a6",style:"bob",beard:false,glasses:false},
        {name:"Nia",gender:"women",skin:"#5c382b",hair:"#191919",shirt:"#f59e0b",style:"coils",beard:false,glasses:false},
        {name:"Mei",gender:"women",skin:"#edc29e",hair:"#2c201b",shirt:"#6366f1",style:"fringe",beard:false,glasses:false}
    ];
    const motivationCards = [
        ["Discipline beats motivation.","#101827","#283c63"], ["Small steps, big results.","#111827","#075985"],
        ["Focus on progress, not perfection.","#1e1b4b","#4c1d95"], ["Do it today.","#171717","#7f1d1d"],
        ["Consistency builds success.","#052e2b","#115e59"], ["Start where you are.","#312e2e","#57534e"],
        ["Make it happen.","#172554","#1d4ed8"], ["One task at a time.","#3f1d2e","#831843"]
    ];
    // Avatars: distinct inline-SVG people with subtle blinking and float motion.
    function avatarSvg(item) {
        const hairShapes = {
            short:`<path d="M27 42Q22 14 49 13Q76 12 74 41L66 31Q48 22 33 34Z" fill="${item.hair}"/>`,
            curly:`<g fill="${item.hair}"><circle cx="31" cy="28" r="10"/><circle cx="43" cy="20" r="11"/><circle cx="57" cy="20" r="11"/><circle cx="69" cy="29" r="10"/><path d="M27 29Q50 10 73 29L69 42H31Z"/></g>`,
            bald:`<path d="M29 33Q29 13 50 13Q72 13 72 34" fill="${item.hair}" opacity=".22"/>`,
            fade:`<path d="M28 35Q27 14 50 14Q73 14 72 35L64 28Q50 24 36 30Z" fill="${item.hair}"/><path d="M27 31L32 45M73 31L68 45" stroke="${item.hair}" stroke-width="4"/>`,
            side:`<path d="M27 39Q23 12 51 13Q78 13 73 39L59 24Q45 34 29 32Z" fill="${item.hair}"/>`,
            wavy:`<path d="M27 40Q20 13 44 15Q54 7 66 18Q79 25 72 43L65 30Q45 21 32 35Z" fill="${item.hair}"/>`,
            long:`<path d="M25 42Q20 11 50 12Q81 12 75 45L74 83L64 87L65 35Q48 24 33 35L35 85L25 81Z" fill="${item.hair}"/>`,
            bun:`<circle cx="63" cy="15" r="10" fill="${item.hair}"/><path d="M27 43Q23 13 49 14Q73 14 73 43L66 30Q48 24 33 34Z" fill="${item.hair}"/>`,
            ponytail:`<path d="M27 40Q23 12 50 13Q78 13 73 42L67 30Q48 23 33 33Z" fill="${item.hair}"/><path d="M70 31Q88 37 77 61Q72 67 70 53Z" fill="${item.hair}"/>`,
            bob:`<path d="M25 44Q19 11 50 12Q82 12 75 47L72 66L63 72L64 36Q47 24 33 36L34 70L26 64Z" fill="${item.hair}"/>`,
            coils:`<g fill="${item.hair}">${Array.from({length:9},(_,i)=>`<circle cx="${28+(i%5)*11}" cy="${20+Math.floor(i/5)*10}" r="9"/>`).join("")}</g><path d="M26 35L29 58M74 35L71 58" stroke="${item.hair}" stroke-width="6"/>`,
            fringe:`<path d="M26 42Q22 12 50 12Q79 12 74 43L65 30Q60 40 51 31Q42 42 33 31Z" fill="${item.hair}"/>`
        };
        const beard = item.beard ? `<path d="M34 48Q50 67 66 48L62 62Q50 76 38 62Z" fill="${item.hair}" opacity=".9"/>` : "";
        const glasses = item.glasses ? `<g fill="none" stroke="#273449" stroke-width="2.5"><rect x="34" y="35" width="13" height="10" rx="4"/><rect x="53" y="35" width="13" height="10" rx="4"/><path d="M47 39H53"/></g>` : "";
        return `<svg viewBox="0 0 100 100" class="animated-person-avatar" aria-hidden="true"><circle cx="50" cy="50" r="49" fill="#e9f1ff"/><path d="M13 100Q15 69 50 68Q85 69 87 100" fill="${item.shirt}"/><path d="M41 62H59V76Q50 83 41 76Z" fill="${item.skin}"/><ellipse cx="50" cy="39" rx="22" ry="26" fill="${item.skin}"/>${hairShapes[item.style]}<g class="avatar-blink"><ellipse cx="42" cy="40" rx="2.2" ry="3" fill="#28212a"/><ellipse cx="58" cy="40" rx="2.2" ry="3" fill="#28212a"/></g><path d="M44 51Q50 55 56 51" fill="none" stroke="#9d5550" stroke-width="2" stroke-linecap="round"/>${beard}${glasses}<path d="M12 100Q14 83 28 78L36 100M88 100Q86 83 72 78L64 100" fill="${item.shirt}"/></svg>`;
    }
    function buildProfileChoices(gender = "men") {
        const avatarRoot = $("avatarChoices"), quoteRoot = $("motivationChoices");
        if (!avatarRoot || !quoteRoot) return;
        avatarRoot.replaceChildren();
        builtInAvatars.forEach((item,index) => {
            if (item.gender !== gender) return;
            const button = document.createElement("button"); button.type="button"; button.className="avatar-choice"; button.setAttribute("aria-label",`Choose ${item.name} illustrated avatar`); button.innerHTML=avatarSvg(item);
            button.addEventListener("click",()=>{localStorage.setItem(photoKey,`avatar:${index}`);renderProfilePhoto();showToast(`${item.name} avatar selected!`);}); avatarRoot.appendChild(button);
        });
        // Quote Cards: restrained gradient cards with serif quote styling.
        if (!quoteRoot.dataset.ready) {
            quoteRoot.dataset.ready="true";
            motivationCards.forEach((item,index)=>{const button=document.createElement("button");button.type="button";button.className="motivation-card-choice";button.innerHTML=`<span class="quote-mark" aria-hidden="true">“</span><span class="quote-card-line"></span><span class="quote-card-text"></span>`;button.querySelector(".quote-card-line").style.background="var(--accent)";button.querySelector(".quote-card-text").textContent=item[0];button.style.background="linear-gradient(135deg,var(--surface-2),color-mix(in srgb,var(--accent) 42%,var(--surface)))";button.addEventListener("click",()=>{localStorage.setItem(photoKey,`quote:${index}`);renderProfilePhoto();showToast("Motivation card selected!");});quoteRoot.appendChild(button);});
        }
    }
    // Custom Quote: saved quotes are scoped to the current account and limited to five.
    const customQuotesKey=`todoDaily_customQuotes_${email}`;
    function getCustomQuotes(){try{const q=JSON.parse(localStorage.getItem(customQuotesKey)||"[]");return Array.isArray(q)?q.filter(x=>typeof x==="string").slice(0,5):[];}catch{return [];}}
    function quoteFontSize(text){const n=String(text||"").length;return n>75?10:n>55?11:n>35?12:14;}
    function buildQuoteCard(text, customIndex=null){const b=document.createElement("button");b.type="button";b.className="motivation-card-choice custom-quote-choice";b.setAttribute("aria-label",`Use quote: ${text}`);b.innerHTML='<span class="quote-mark" aria-hidden="true">“</span><span class="quote-card-line"></span><span class="quote-card-text"></span>';b.querySelector('.quote-card-line').style.background='var(--accent)';const t=b.querySelector('.quote-card-text');t.textContent=text;t.style.fontSize=`${quoteFontSize(text)}px`;b.style.background='linear-gradient(135deg,var(--surface-2),color-mix(in srgb,var(--accent) 42%,var(--surface)))';b.addEventListener('click',()=>{if(customIndex!==null)localStorage.setItem(photoKey,`customquote:${customIndex}`);else localStorage.setItem(photoKey,`quote:${motivationCards.findIndex(q=>q[0]===text)}`);renderProfilePhoto();showToast('Motivation card selected!');});if(customIndex!==null){const del=document.createElement('span');del.className='custom-quote-delete';del.textContent='✖';del.setAttribute('role','button');del.setAttribute('tabindex','0');del.setAttribute('aria-label','Delete custom quote');del.addEventListener('click',e=>{e.stopPropagation();const selected=localStorage.getItem(photoKey)||'';const selectedIndex=selected.startsWith('customquote:')?Number(selected.split(':')[1]):-1;const list=getCustomQuotes();list.splice(customIndex,1);localStorage.setItem(customQuotesKey,JSON.stringify(list));if(selectedIndex===customIndex)localStorage.removeItem(photoKey);else if(selectedIndex>customIndex)localStorage.setItem(photoKey,`customquote:${selectedIndex-1}`);renderCustomQuoteGrid();renderProfilePhoto();});del.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();del.click();}});b.appendChild(del);}return b;}
    function renderCustomQuoteGrid(){const root=$('motivationChoices');if(!root)return;root.querySelectorAll('.custom-quote-choice').forEach(n=>n.remove());getCustomQuotes().forEach((q,i)=>root.appendChild(buildQuoteCard(q,i)));}
    function openCustomQuoteForm(){let modal=$('customQuoteModal');if(!modal){modal=document.createElement('div');modal.id='customQuoteModal';modal.className='modal-overlay';modal.hidden=true;modal.innerHTML=`<section class="confirm-modal custom-quote-modal" role="dialog" aria-modal="true" aria-labelledby="customQuoteTitle" tabindex="-1"><h2 id="customQuoteTitle">Customize your quote</h2><label for="customQuoteInput">Your motivation quote</label><input id="customQuoteInput" maxlength="160" type="text" autocomplete="off" placeholder="I will win"><p id="customQuoteCounter" aria-live="polite">0/10 words</p><p id="customQuoteError" class="field-error" role="alert"></p><h3>Live preview</h3><div id="customQuotePreview" class="custom-quote-preview"><span class="quote-mark">“</span><span class="quote-card-line"></span><span id="customQuotePreviewText">Your quote appears here</span></div><div class="modal-actions"><button type="button" class="btn btn-primary" id="useCustomQuote">Use as profile picture</button><button type="button" class="btn btn-outline" id="cancelCustomQuote">Cancel</button></div></section>`;document.body.appendChild(modal);const input=modal.querySelector('#customQuoteInput'),counter=modal.querySelector('#customQuoteCounter'),err=modal.querySelector('#customQuoteError'),preview=modal.querySelector('#customQuotePreview'),previewText=modal.querySelector('#customQuotePreviewText');const update=()=>{const val=input.value.trim(),words=val?val.split(/\s+/).length:0,validChars=/^[A-Za-z0-9 .,!?'-]*$/.test(input.value);counter.textContent=`${words}/10 words`;counter.style.color=words>10?'#ef4444':'';err.textContent=words>10?'Please use 10 words or fewer.':!validChars?'Use only letters, numbers, spaces, and basic punctuation.':'';previewText.textContent=val||'Your quote appears here';previewText.style.fontSize=`${quoteFontSize(val)}px`;preview.classList.toggle('invalid-quote',words>10||!validChars);};input.addEventListener('input',update);modal.querySelector('#cancelCustomQuote').addEventListener('click',()=>modal.hidden=true);modal.addEventListener('click',e=>{if(e.target===modal)modal.hidden=true;});modal.querySelector('#useCustomQuote').addEventListener('click',()=>{const val=input.value.trim(),words=val?val.split(/\s+/).length:0;update();if(!val||words>10||!/^[A-Za-z0-9 .,!?'-]+$/.test(val)){err.textContent=words>10?'Please use 10 words or fewer.':'Enter a quote using the allowed characters.';input.focus();return;}let list=getCustomQuotes();if(!list.includes(val)){if(list.length>=5){err.textContent='You can save up to 5 custom quotes. Delete one first.';return;}list.push(val);}localStorage.setItem(customQuotesKey,JSON.stringify(list));const index=list.indexOf(val);localStorage.setItem(photoKey,`customquote:${index}`);renderCustomQuoteGrid();renderProfilePhoto();modal.hidden=true;showToast('Your custom motivation card is saved!');});}modal.hidden=false;modal.querySelector('#customQuoteInput').value='';modal.querySelector('#customQuoteInput').dispatchEvent(new Event('input'));requestAnimationFrame(()=>modal.querySelector('#customQuoteInput').focus());}
    const customQuoteBtn=document.createElement('button');customQuoteBtn.type='button';customQuoteBtn.className='btn btn-outline btn-small customize-quote-btn';customQuoteBtn.textContent='Customize your quote';customQuoteBtn.addEventListener('click',openCustomQuoteForm);$('motivationChoices')?.parentElement?.insertBefore(customQuoteBtn,$('motivationChoices').nextSibling);
    function renderProfilePhoto(){const frame=$('profilePhotoFrame');if(!frame)return;const value=localStorage.getItem(photoKey)||'';frame.replaceChildren();frame.className='profile-photo-frame';frame.style.background='';if(value.startsWith('data:image/')){const img=document.createElement('img');img.src=value;img.alt=`${username}'s profile photo`;frame.appendChild(img);}else if(value.startsWith('avatar:')){const item=builtInAvatars[Number(value.split(':')[1])]||builtInAvatars[0];frame.classList.add('avatar-photo');frame.innerHTML=avatarSvg(item);}else if(value.startsWith('quote:')){const item=motivationCards[Number(value.split(':')[1])]||motivationCards[0];frame.classList.add('quote-photo');frame.style.background=`linear-gradient(135deg,var(--surface-2),color-mix(in srgb,var(--accent) 45%,var(--surface)))`;const quote=document.createElement('span');quote.textContent=item[0];quote.style.fontSize=`${quoteFontSize(item[0])}px`;frame.appendChild(quote);}else if(value.startsWith('customquote:')){const item=getCustomQuotes()[Number(value.split(':')[1])]||'I will win';frame.classList.add('quote-photo');frame.style.background='linear-gradient(135deg,var(--surface-2),color-mix(in srgb,var(--accent) 45%,var(--surface)))';const quote=document.createElement('span');quote.textContent=item;quote.style.fontSize=`${quoteFontSize(item)}px`;frame.appendChild(quote);}else{const span=document.createElement('span');span.id='profileAvatarLetter';span.textContent=username.charAt(0).toUpperCase();frame.appendChild(span);}}
    
    document.querySelectorAll("[data-avatar-tab]").forEach(tab=>tab.addEventListener("click",()=>{document.querySelectorAll("[data-avatar-tab]").forEach(other=>{const active=other===tab;other.classList.toggle("selected",active);other.setAttribute("aria-selected",String(active));});buildProfileChoices(tab.dataset.avatarTab);}));
    updateIdentity(); buildProfileChoices(); renderCustomQuoteGrid(); renderProfilePhoto();

    // Toasts and praise
    function showToast(message, icon = "✓", duration = 3000, action = null) {
        const version = ++toastVersion;
        clearTimeout(toastTimer);
        $("toastMessage").textContent = message;
        $("toastIcon").textContent = icon;
        const actionButton = $("toastAction");
        if (actionButton) {
            actionButton.hidden = typeof action !== "function";
            actionButton.textContent = action ? "Undo" : "";
            actionButton.onclick = action || null;
        }
        $("toast").classList.add("show");
        toastTimer = setTimeout(() => {
            if (version === toastVersion) {
                $("toast").classList.remove("show");
                if (actionButton) { actionButton.hidden = true; actionButton.onclick = null; }
            }
        }, duration);
    }
    function showPraise(task) {
        let index = Math.floor(Math.random() * praiseOpeners.length);
        if (index === lastPraise) index = (index + 1 + Math.floor(Math.random() * (praiseOpeners.length - 1))) % praiseOpeners.length;
        lastPraise = index;
        const activeLeft = tasks.filter(item => !item.completed).length;
        const firstLine = praiseStyles[Math.floor(Math.random() * praiseStyles.length)](praiseOpeners[index], username, task.text);
        const secondLine = activeLeft > 1 ? `There are ${activeLeft} more tasks to complete.` : activeLeft === 1 ? "Only 1 more task to complete." : `Amazing, ${username}! You have completed ALL your tasks today! 🏆`;
        showToast(`${firstLine}${String.fromCharCode(10)}${secondLine}`, "🎉", 4000);
    }

    // Weekly Data
    const dayKeys = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    const dayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    // Pie Colors: fixed, high-contrast palette independent of the selected theme.
    const dayColors = ["#e63946", "#f4a261", "#f9c74f", "#2a9d8f", "#4361ee", "#9b5de5", "#f15bb5"];
    function dateKey(date) {
        const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    function startOfWeek(date = appNow()) {
        const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        const offset = (d.getDay() + 6) % 7;
        d.setDate(d.getDate() - offset);
        return d;
    }
    function readWeeklyData() {
        try {
            const data = JSON.parse(localStorage.getItem(weeklyKey) || "{}");
            return data && typeof data === "object" && !Array.isArray(data) ? data : {};
        } catch { return {}; }
    }
    // Daily Log: completed IDs and the highest planned-task count are permanent for each date.
    function readDailyLog() {
        let parsed = {};
        try { parsed = JSON.parse(localStorage.getItem(dailyLogKey) || "{}"); } catch {}
        const log = {};
        Object.entries(parsed && typeof parsed === "object" ? parsed : {}).forEach(([day, value]) => {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
            if (typeof value === "number") log[day] = { completedTaskIds: Array.from({length: Math.max(0, value)}, (_,i) => `legacy-${day}-${i}`), total: Math.max(0,value), planned: Math.max(tasks.length, value) };
            else if (value && typeof value === "object") {
                const ids = Array.isArray(value.completedTaskIds) ? [...new Set(value.completedTaskIds.map(String))] : [];
                log[day] = { completedTaskIds: ids, total: Math.max(Number(value.total)||0, ids.length), planned: Math.max(Number(value.planned)||0, Number(value.tasksPlanned)||0) };
            }
        });
        return log;
    }
    function saveDailyLog(log) {
        try { localStorage.setItem(dailyLogKey, JSON.stringify(log)); } catch { showToast("Could not save progress. Check browser storage.", "!"); }
    }
    // Which tasks count for a date: Daily Progress, that weekday's own list (Mon..Fri or Sat/Sun) and today's plan.
    // Tasks that belong to other days never change this day's percentage.
    function eligibleTasksForDate(date = appNow()) {
        const id = dayKeys[(date.getDay() + 6) % 7];
        const dayKeyNow = dateKey(date);
        return [...readTaskArray(dailyStorageKey), ...readTaskArray(`${weekTasksKey}_${id}`).filter(t => !t.onDate || t.onDate === dayKeyNow)];
    }
    function syncTodayLog(log, completedChange) {
        const today = dateKey(appNow());
        log[today] ||= { completedTaskIds: [], total: 0, planned: 0 };
        const entry = log[today], eligible = eligibleTasksForDate(), eligibleIds = new Set(eligible.map(t => String(t.id)));
        let ids = Array.isArray(entry.completedTaskIds) ? entry.completedTaskIds.map(String) : [];
        if (completedChange) {
            const id = String(completedChange.task.id);
            ids = ids.filter(x => x !== id);
            if (completedChange.completed && eligibleIds.has(id)) ids.push(id);
        }
        entry.completedTaskIds = [...new Set(ids.filter(x => eligibleIds.has(x) || x.startsWith("legacy-")))];
        entry.total = entry.completedTaskIds.length;
        entry.planned = Math.max(eligible.length, entry.total);
        return entry;
    }
    function updatePlannedCount() {
        const log = readDailyLog();
        syncTodayLog(log);
        saveDailyLog(log);
    }
    // Earlier versions counted every saved task on every day. Repair past days once, using the tasks of that weekday.
    function repairPastPlanned() {
        const flag = `todoDaily_plannedFix_v1_${email}`;
        try { if (localStorage.getItem(flag)) return; } catch {}
        const log = readDailyLog(), today = dateKey(appNow());
        const dailyCount = readTaskArray(dailyStorageKey).filter(t => !t.oneDay).length;
        Object.keys(log).forEach(day => {
            if (day === today) return;
            const id = dayKeys[(new Date(`${day}T12:00:00`).getDay() + 6) % 7];
            const estimate = dailyCount + readTaskArray(`${weekTasksKey}_${id}`).length;
            const entry = log[day], done = Math.max(Number(entry.total) || 0, entry.completedTaskIds.length);
            if ((Number(entry.planned) || 0) > estimate) entry.planned = Math.max(estimate, done);
        });
        saveDailyLog(log);
        try { localStorage.setItem(flag, "1"); } catch {}
    }
    // Completed Count: the log mirrors current ticks and never becomes negative.
    function recordDailyCompletion(task, completed) {
        const log = readDailyLog();
        syncTodayLog(log, { task, completed });
        saveDailyLog(log);
    }
    function countForDay(entry) { return Math.max(0, Number(entry?.total)||0); }

    function saveWeeklyData() {
        const history = readWeeklyData(); const log = readDailyLog();
        const currentWeekStart = dateKey(startOfWeek());
        const weekKeys = new Set(Object.keys(history).filter(key => /^\d{4}-\d{2}-\d{2}$/.test(key)));
        Object.keys(log).forEach(day => weekKeys.add(dateKey(startOfWeek(new Date(`${day}T12:00:00`)))));
        weekKeys.add(currentWeekStart);
        [...weekKeys].sort().forEach(weekStart => {
            const daily = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0 };
            const plannedDaily = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0 };
            Object.entries(log).forEach(([day, entry]) => {
                if (dateKey(startOfWeek(new Date(`${day}T12:00:00`))) !== weekStart) return;
                const key = dayKeys[(new Date(`${day}T12:00:00`).getDay()+6)%7];
                daily[key] = countForDay(entry); plannedDaily[key] = Math.max(0, Number(entry.planned)||0);
            });
            const totalCompleted = Object.values(daily).reduce((a,b)=>a+b,0);
            const totalPlanned = Object.values(plannedDaily).reduce((a,b)=>a+b,0);
            history[weekStart] = { weekStart, daily, plannedDaily, totalCompleted, totalTasks: totalPlanned, completionPercent: totalPlanned ? Math.min(100, Math.round(totalCompleted/totalPlanned*100)) : 0 };
        });
        const keys = Object.keys(history).sort(); keys.slice(0, Math.max(0, keys.length-52)).forEach(key=>delete history[key]);
        try { localStorage.setItem(weeklyKey, JSON.stringify(history)); } catch { showToast("Could not save weekly progress. Check browser storage.", "!"); }
        return history;
    }
    function weekRangeLabel(weekStart) {
        const start = new Date(`${weekStart}T12:00:00`);
        const end = new Date(start);
        end.setDate(end.getDate() + 6);
        const fmt = date => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
        return `${fmt(start)} – ${fmt(end)}`;
    }
    function currentWeekCompleted(record) {
        return record ? Number(record.totalCompleted) || 0 : 0;
    }

    // Charts: bars use the day's planned count; pie colors remain fixed across themes.
    function renderBarChart(record) {
        const todayIndex=(appNow().getDay()+6)%7;
        const counts=dayKeys.map(k=>Number(record.daily?.[k])||0), planned=dayKeys.map(k=>Number(record.plannedDaily?.[k])||0);
        $("weeklyBarChart").innerHTML=dayLabels.map((day,i)=>{const pct=planned[i]?Math.min(100,counts[i]/planned[i]*100):0;return `<div class="bar-column"><span class="bar-count">${counts[i]}/${planned[i]}</span><div class="bar-track" aria-label="${day}: ${counts[i]} of ${planned[i]} completed"><div class="bar-value ${i===todayIndex?"is-today":""}" style="height:${pct}%"></div></div><span class="bar-day">${day}</span></div>`;}).join("");
    }
    function renderDonut(record) {
        const counts=dayKeys.map(k=>Number(record.daily?.[k])||0), total=counts.reduce((a,b)=>a+b,0), r=42, circ=2*Math.PI*r; let offset=0;
        const segments=counts.map((v,i)=>{if(!v||!total)return "";const len=v/total*circ;const out=`<circle cx="50" cy="50" r="${r}" fill="none" stroke="${dayColors[i]}" stroke-width="13" stroke-dasharray="${len} ${circ-len}" stroke-dashoffset="${-offset}" transform="rotate(-90 50 50)"/>`;offset+=len;return out;}).join("");
        $("weeklyDonutChart").innerHTML=`<svg viewBox="0 0 100 100" role="img" aria-label="Weekly completed tasks donut chart"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--border)" stroke-width="13"/>${segments}<text x="50" y="47" class="donut-center-value" text-anchor="middle">${total}</text><text x="50" y="60" class="donut-center-label" text-anchor="middle">done</text></svg>`;
        $("weeklyDonutLegend").innerHTML=dayLabels.map((d,i)=>`<div class="legend-item"><span class="legend-dot" style="background:${dayColors[i]}"></span><span>${d}</span><strong>${counts[i]}</strong></div>`).join("");
    }
    function renderPieChart(record) {
        const counts=dayKeys.map(k=>Number(record.daily?.[k])||0), total=counts.reduce((a,b)=>a+b,0);let angle=-Math.PI/2;
        const slices=counts.map((v,i)=>{if(!v||!total)return "";const next=angle+v/total*Math.PI*2,x1=50+42*Math.cos(angle),y1=50+42*Math.sin(angle),x2=50+42*Math.cos(next),y2=50+42*Math.sin(next);const large=next-angle>Math.PI?1:0;const path=total===v?`<circle cx="50" cy="50" r="42" fill="${dayColors[i]}"/>`:`<path d="M50 50 L${x1} ${y1} A42 42 0 ${large} 1 ${x2} ${y2} Z" fill="${dayColors[i]}"/>`;angle=next;return path;}).join("");
        $("weeklyDonutChart").innerHTML=`<svg viewBox="0 0 100 100" role="img" aria-label="Weekly completed tasks pie chart">${slices}</svg>`;
        $("weeklyDonutLegend").innerHTML=dayLabels.map((d,i)=>`<div class="legend-item"><span class="legend-dot" style="background:${dayColors[i]}"></span><span>${d}</span><strong>${counts[i]}</strong></div>`).join("");
    }
    // Line Chart: percentage axis, grid, smooth curve, accessible exact-value tooltips, draw animation.
    function renderProfessionalLine(target, points, label) {
        if(!target)return;const W=700,H=270,L=48,R=20,T=28,B=52,plotW=W-L-R,plotH=H-T-B;
        const coords=points.map((p,i)=>({...p,x:L+(points.length===1?plotW/2:i*plotW/(points.length-1)),y:T+(100-Math.max(0,Math.min(100,p.value)))/100*plotH}));
        const path=coords.map((p,i)=>i===0?`M ${p.x} ${p.y}`:`${i===1?'L':'L'} ${p.x} ${p.y}`).join(' ');
        const smooth=coords.length>2?coords.reduce((out,p,i)=>{if(i===0)return `M ${p.x} ${p.y}`;const prev=coords[i-1],mid=(prev.x+p.x)/2;return `${out} C ${mid} ${prev.y}, ${mid} ${p.y}, ${p.x} ${p.y}`;},''):path;
        const grid=[0,25,50,75,100].map(v=>{const y=T+(100-v)/100*plotH;return `<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" class="chart-gridline"/><text x="${L-9}" y="${y+4}" class="line-axis-label" text-anchor="end">${v}%</text>`;}).join('');
        target.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}" preserveAspectRatio="xMidYMid meet">${grid}<path d="${smooth}" class="professional-line" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/><style>.professional-line{stroke-dasharray:1200;stroke-dashoffset:1200;animation:chart-draw 1.2s ease forwards}@keyframes chart-draw{to{stroke-dashoffset:0}}</style>${coords.map(p=>`<g tabindex="0" role="img" aria-label="${p.label}: ${p.value}%"><title>${p.label}: ${p.value}%</title><circle cx="${p.x}" cy="${p.y}" r="5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"><title>${p.label}: ${p.value}%</title></circle><text x="${p.x}" y="${Math.max(T+12,p.y-11)}" class="line-point-value" text-anchor="middle">${p.value}%</text><text x="${p.x}" y="${H-20}" class="line-point-label" text-anchor="middle">${p.label}</text></g>`).join('')}</svg>`;
    }
    function renderLineChart(records) { renderProfessionalLine($("weekLineChart"),records.map(r=>({value:Number(r.completionPercent)||0,label:new Date(`${r.weekStart}T12:00:00`).toLocaleDateString(undefined,{day:'numeric',month:'short'})})),"Weekly completion percentages"); }
    function renderWeekDayTrend(record,target) {
        const counts=dayKeys.map(k=>Number(record.daily?.[k])||0), planned=dayKeys.map(k=>Number(record.plannedDaily?.[k])||0);
        renderProfessionalLine(target,dayLabels.map((label,i)=>({label,value:planned[i]?Math.round(counts[i]/planned[i]*100):0})),"Daily completion percentages Monday through Sunday");
    }

    function renderWeeklyProgress() {
        const history = saveWeeklyData();
        const keys = Object.keys(history).sort();
        const currentKey = dateKey(startOfWeek());
        const current = history[currentKey];
        const completed = currentWeekCompleted(current);
        const planned = Object.values(current?.plannedDaily || {}).reduce((sum,value)=>sum+(Number(value)||0),0);
        $("weekRangeLabel").textContent = weekRangeLabel(currentKey);
        $("weeklyEmpty").hidden = planned > 0;
        $("weeklyCharts").hidden = planned === 0;
        if (planned > 0) {
            renderBarChart(current);
            renderDonut(current);
            renderWeekDayTrend(current, $("weeklyTrendChart"));
            $("weekCompletedCount").textContent = completed;
            $("weekActiveCount").textContent = tasks.filter(task => !task.completed).length;
            $("weekPercentLabel").textContent = `${current.completionPercent}%`;
            $("weekPercentFill").style.width = `${current.completionPercent}%`;
        }
        const sortedRecords = keys.map(key => history[key]).filter(record => record && record.weekStart).slice(-8);
        const hasComparison = keys.length >= 2;
        $("weekComparison").hidden = !hasComparison;
        $("comparisonNote").hidden = hasComparison;
        if (hasComparison) {
            renderLineChart(sortedRecords);
            const previous = history[keys[keys.indexOf(currentKey) - 1]];
            const nowPercent = Number(current?.completionPercent) || 0;
            const previousPercent = Number(previous?.completionPercent) || 0;
            const badge = $("weekComparisonBadge");
            badge.className = "comparison-badge";
            if (nowPercent > previousPercent && previousPercent === 0) {
                badge.classList.add("neutral");
                badge.textContent = "New progress!";
            } else if (nowPercent > previousPercent) {
                const change = Math.round(((nowPercent - previousPercent) / previousPercent) * 100);
                badge.classList.add("up");
                badge.textContent = `▲ +${change}% vs last week`;
            } else if (nowPercent < previousPercent) {
                const change = Math.round(((previousPercent - nowPercent) / previousPercent) * 100);
                badge.classList.add("down");
                badge.textContent = `▼ -${change}% vs last week`;
            } else {
                badge.classList.add("neutral");
                badge.textContent = "No change vs last week";
            }
        }
        if (typeof updateWeeklyChartType === "function") updateWeeklyChartType();
    }

    // Weekly chart type and popup
    const weeklyChartType = $("weeklyChartType");
    if (weeklyChartType) {
        weeklyChartType.value = localStorage.getItem(weeklyChartKey) || "bar-pie";
        if (!['bar-pie','bar','line','pie','donut'].includes(weeklyChartType.value)) weeklyChartType.value = "bar";
        weeklyChartType.addEventListener("change", () => {
            localStorage.setItem(weeklyChartKey, weeklyChartType.value);
            updateWeeklyChartType();
        });
    }
    function updateWeeklyChartType() {
        const type = weeklyChartType?.value || "bar-pie";
        $("weeklyBarCard").hidden = !["bar-pie", "bar"].includes(type);
        $("weeklyDonutCard").hidden = !["bar-pie", "pie", "donut"].includes(type);
        $("weeklyTrendCard").hidden = type !== "line";
        const currentRecord = saveWeeklyData()[dateKey(startOfWeek())];
        if (type === "pie" || type === "bar-pie") { $("weeklyDonutChart").classList.add("pie-chart-mode"); if (currentRecord) renderPieChart(currentRecord); }
        else { $("weeklyDonutChart").classList.remove("pie-chart-mode"); if (currentRecord) renderDonut(currentRecord); }
        if (currentRecord) renderWeekDayTrend(currentRecord, $("weeklyTrendChart"));
    }
    const weeklyModal = $("weeklyModal");
    let weeklyModalReturnFocus = null;
    function openWeeklyModal() {
        weeklyModalReturnFocus = document.activeElement;
        weeklyModal.hidden = false;
        document.body.classList.add("modal-open");
        updateWeeklyChartType();
        requestAnimationFrame(() => weeklyModal.querySelector(".weekly-modal")?.focus());
    }
    function closeWeeklyModal() {
        weeklyModal.hidden = true;
        document.body.classList.remove("modal-open");
        weeklyModalReturnFocus?.focus?.();
    }
    $("viewWeeklyProgress").addEventListener("click", openWeeklyModal);
    $("closeWeeklyModal").addEventListener("click", closeWeeklyModal);
    $("closeWeeklyModalBottom").addEventListener("click", closeWeeklyModal);
    weeklyModal.addEventListener("click", event => { if (event.target === weeklyModal) closeWeeklyModal(); });

    // Profile panel
    const profileToggle = $("profileToggle");
    const profilePanel = $("profilePanel");
    const profileBackdrop = $("profileBackdrop");
    function openProfilePanel() {
        profilePanel.hidden = false;
        profileBackdrop.hidden = false;
        profilePanel.inert = false;
        profilePanel.setAttribute("aria-hidden", "false");
        profileToggle.setAttribute("aria-expanded", "true");
        profileToggle.setAttribute("aria-label", "Close profile menu");
        profileToggle.classList.add("is-open");
        requestAnimationFrame(() => {
            profilePanel.classList.add("open");
            profileBackdrop.classList.add("visible");
        });
    }
    function closeProfilePanel(returnFocus = false) {
        if (profilePanel.hidden) return;
        profilePanel.classList.remove("open");
        profileBackdrop.classList.remove("visible");
        profilePanel.setAttribute("aria-hidden", "true");
        profilePanel.inert = true;
        profileToggle.setAttribute("aria-expanded", "false");
        profileToggle.setAttribute("aria-label", "Open profile menu");
        profileToggle.classList.remove("is-open");
        setTimeout(() => {
            profilePanel.hidden = true;
            profileBackdrop.hidden = true;
        }, 220);
        if (returnFocus) profileToggle.focus();
    }
    profileToggle.addEventListener("click", () => {
        if (profilePanel.hidden) openProfilePanel();
        else closeProfilePanel();
    });
    $("closeProfilePanel").addEventListener("click", () => closeProfilePanel(true));
    profileBackdrop.addEventListener("click", () => closeProfilePanel());
    document.addEventListener("click", event => {
        if (weeklyModal && !weeklyModal.hidden) return;
        if (!$("confirmModal").hidden || !$("galleryPermissionModal").hidden || !$("reminderCalendarModal").hidden || !$("alertModal").hidden) return;
        if (!profilePanel.hidden && !profilePanel.contains(event.target) && !profileToggle.contains(event.target)) closeProfilePanel();
    });

    // Custom confirmation modals
    function closeModal() {
        $("confirmModal").hidden = true;
        modalAction = null;
        if (modalReturnToPanel) {
            modalReturnToPanel = false;
            if (profilePanel.hidden) openProfilePanel();
        }
        if (lastFocusedElement && document.contains(lastFocusedElement)) {
            lastFocusedElement.focus();
        } else if (!profilePanel.hidden) {
            $("editProfileBtn")?.focus();
        } else {
            profileToggle.focus();
        }
    }
    function openModal({ title, description, buttons, returnToPanel = true }) {
        lastFocusedElement = document.activeElement;
        modalReturnToPanel = returnToPanel;
        $("modalTitle").textContent = title;
        $("modalDescription").textContent = description;
        const confirmDialog = $("confirmModal").querySelector(".confirm-modal");
        confirmDialog.classList.toggle("clear-data-confirm-modal", title === "Clear data?");
        $("modalError").textContent = "";
        const actions = $("modalActions");
        actions.replaceChildren();
        buttons.forEach(item => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = `btn ${item.primary ? "btn-primary" : "btn-outline"} modal-action`;
            button.textContent = item.label;
            button.addEventListener("click", () => item.action());
            actions.appendChild(button);
        });
        $("confirmModal").hidden = false;
        requestAnimationFrame(() => {
            const dialog = $("confirmModal").querySelector(".confirm-modal");
            dialog.focus();
            actions.querySelector("button")?.focus();
        });
    }
    $("confirmModal").addEventListener("click", event => {
        if (event.target === $("confirmModal")) closeModal();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            if (!$("galleryPermissionModal").hidden) closeGalleryPermission();
            else if (!$("reminderCalendarModal").hidden) closeCalendar();
            else if (!$("alertModal").hidden) $("alertModal").hidden = true;
            else if (!$("confirmModal").hidden) closeModal();
            else if (weeklyModal && !weeklyModal.hidden) closeWeeklyModal();
            else if ($("taskAlarmModal") && !$("taskAlarmModal").hidden) closeAlarmModal("stop");
            else if ($("taskAlarmEditModal") && !$("taskAlarmEditModal").hidden) $("taskAlarmEditModal").hidden = true;
            else if ($("customQuoteModal") && !$("customQuoteModal").hidden) $("customQuoteModal").hidden = true;
            else if (!profilePanel.hidden) closeProfilePanel(true);
        }
        if (event.key === "Tab") {
            const overlays = [$("confirmModal"), $("galleryPermissionModal"), $("reminderCalendarModal"), $("alertModal"), weeklyModal, $("customQuoteModal"), $("taskAlarmEditModal"), $("taskAlarmModal")];
            const activeOverlay = overlays.find(overlay => overlay && !overlay.hidden);
            if (!activeOverlay) return;
            const dialog = activeOverlay.querySelector('[role="dialog"]');
            const focusable = dialog ? [...dialog.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')].filter(el => !el.hidden) : [];
            if (!focusable.length) return;
            const first = focusable[0], last = focusable[focusable.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
    });

    // Profile name and photo editor
    $("editProfileBtn").addEventListener("click", () => {
        const view = $("profileEditView");
        view.hidden = !view.hidden;
        if (!view.hidden) { $("newProfileName").value = username; $("nameEditError").textContent = ""; $("newProfileName").focus(); }
    });
    $("cancelNameEdit").addEventListener("click", () => {
        $("profileEditView").hidden = true;
        $("nameEditError").textContent = "";
    });
    $("nameEditForm").addEventListener("submit", event => {
        event.preventDefault();
        const newName = normalizeName($("newProfileName").value);
        if (!validName(newName)) {
            $("nameEditError").textContent = "Use 3–20 characters: letters and numbers, with single spaces between words. Symbols and underscores aren't allowed.";
            $("newProfileName").focus(); return;
        }
        const freshAccounts = getAccounts();
        if (!freshAccounts[email]) { $("nameEditError").textContent = "Could not find this account. Please sign in again."; return; }
        freshAccounts[email].username = newName; setAccounts(freshAccounts); accounts = freshAccounts; account = freshAccounts[email];
        $("profileEditView").hidden = true; updateIdentity(); renderTasks(); showToast("Profile name updated.", "✓");
    });
    // Gallery Permission: ask once per user before opening the browser file picker.
    const galleryPermissionKey = `todoDaily_galleryPermission_${email}`;
    const galleryPermissionModal = $("galleryPermissionModal");
    function closeGalleryPermission() { galleryPermissionModal.hidden = true; $("chooseGalleryBtn").focus(); }
    $("chooseGalleryBtn").addEventListener("click", () => {
        if (localStorage.getItem(galleryPermissionKey) === "allowed") { $("profilePhotoFile").click(); return; }
        galleryPermissionModal.hidden = false;
        requestAnimationFrame(() => galleryPermissionModal.querySelector("[role=dialog]")?.focus());
    });
    $("allowGalleryBtn").addEventListener("click", () => { localStorage.setItem(galleryPermissionKey, "allowed"); galleryPermissionModal.hidden = true; $("profilePhotoFile").click(); });
    $("denyGalleryBtn").addEventListener("click", () => { closeGalleryPermission(); showToast("Gallery access denied", "!"); });
    $("resetGalleryPermission").addEventListener("click", event => { event.preventDefault(); localStorage.removeItem(galleryPermissionKey); showToast("Gallery permission reset."); });
    galleryPermissionModal.addEventListener("click", event => { if (event.target === galleryPermissionModal) closeGalleryPermission(); });

    $("profilePhotoFile").addEventListener("change", event => {
        const file = event.target.files?.[0]; if (!file) return;
        if (!file.type.startsWith("image/")) { $("photoError").textContent = "Please choose a valid image file."; event.target.value = ""; return; }
        $("photoError").textContent = "";
        const reader = new FileReader();
        reader.onerror = () => { $("photoError").textContent = "Could not read this image. Please try another file."; };
        reader.onload = () => {
            const image = new Image();
            image.onerror = () => { $("photoError").textContent = "This image could not be opened."; };
            image.onload = () => {
                const canvas = document.createElement("canvas"); canvas.width = 200; canvas.height = 200;
                const ctx = canvas.getContext("2d");
                const side = Math.min(image.width, image.height); const sx = (image.width - side) / 2; const sy = (image.height - side) / 2;
                ctx.drawImage(image, sx, sy, side, side, 0, 0, 200, 200);
                try { localStorage.setItem(photoKey, canvas.toDataURL("image/jpeg", .82)); renderProfilePhoto(); showToast("Profile photo updated!"); }
                catch { $("photoError").textContent = "This photo is too large for browser storage. Try a smaller image."; }
            };
            image.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
    $("removeProfilePhoto").addEventListener("click", () => { localStorage.removeItem(photoKey); renderProfilePhoto(); showToast("Profile photo removed."); });

    // Account page
    $("openAccountPage").addEventListener("click", () => { window.location.href = "account.html"; });

    // Calendar: monthly date picker and reminder editor.
    // Reminders: user-scoped reminders with one-time alerts and missed alerts.
    const remindersKey = `todoDaily_reminders_${email}`;
    const reminderPageOpenedAt = Date.now();
    let reminders = [];
    let calendarCursor = new Date(); calendarCursor.setDate(1);
    let selectedReminderDate = dateKey(new Date());
    let editingReminderId = null;
    function loadReminders() {
        try { const parsed=JSON.parse(localStorage.getItem(remindersKey)||"[]"); reminders=Array.isArray(parsed)?parsed.filter(r=>r&&typeof r.id==="string"&&typeof r.title==="string"&&Number.isFinite(Number(r.timestamp))).map(r=>({...r})):[]; }
        catch { reminders=[]; }
    }
    function saveReminders() { try { localStorage.setItem(remindersKey,JSON.stringify(reminders)); return true; } catch { showToast("Could not save reminder. Browser storage may be full.","!"); return false; } }
    function reminderDateTime(dateString) {
        const parts=selectedTimeParts("reminderHour","reminderMinute","reminderAmPm");
        const [y,m,d]=dateString.split("-").map(Number); return new Date(y,m-1,d,parts.hours,parts.minutes,0,0);
    }
    function openCalendar() {
        $("reminderCalendarModal").hidden=false; renderCalendar(); renderReminderLists();
        requestAnimationFrame(()=>$("reminderCalendarModal").querySelector("[role=dialog]")?.focus());
    }
    function closeCalendar() { $("reminderCalendarModal").hidden=true; $("openReminderCalendar").focus(); }
    function renderCalendar() {
        const year=calendarCursor.getFullYear(), month=calendarCursor.getMonth();
        $("calendarMonthTitle").textContent=calendarCursor.toLocaleDateString(undefined,{month:"long",year:"numeric"});
        const grid=$("calendarGrid"); grid.replaceChildren();
        const firstDay=new Date(year,month,1).getDay(), daysInMonth=new Date(year,month+1,0).getDate();
        for(let i=0;i<firstDay;i++){const blank=document.createElement("span");blank.className="calendar-blank";blank.setAttribute("aria-hidden","true");grid.appendChild(blank);}
        const today=dateKey(new Date());
        for(let day=1;day<=daysInMonth;day++){
            const date=new Date(year,month,day,12); const key=dateKey(date); const button=document.createElement("button");button.type="button";button.className="calendar-day";button.textContent=String(day);button.setAttribute("role","gridcell");button.setAttribute("aria-label",date.toLocaleDateString(undefined,{dateStyle:"full"}));
            if(key===today)button.classList.add("today");if(key===selectedReminderDate)button.classList.add("selected");if(reminders.some(r=>dateKey(new Date(Number(r.timestamp)))===key))button.classList.add("has-reminder");
            button.addEventListener("click",()=>{selectedReminderDate=key;$("reminderDateInput").value=key;$("reminderEditor").hidden=false;editingReminderId=null;$("reminderFormTitle").textContent="Add reminder";$("reminderTitleInput").value="";$("reminderError").textContent="";renderCalendar();renderReminderLists();$("reminderTitleInput").focus();});grid.appendChild(button);
        }
    }
    function renderReminderRow(reminder) {
        const row=document.createElement("div");row.className="reminder-row";
        const date=new Date(Number(reminder.timestamp));const details=document.createElement("div");details.className="reminder-row-copy";const title=document.createElement("strong");title.textContent=reminder.title;const meta=document.createElement("small");meta.textContent=date.toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});details.append(title,meta);
        const actions=document.createElement("div");actions.className="reminder-row-actions";const edit=document.createElement("button");edit.type="button";edit.className="btn btn-outline btn-small";edit.textContent="Edit";edit.addEventListener("click",()=>editReminder(reminder));const del=document.createElement("button");del.type="button";del.className="btn btn-outline btn-small";del.textContent="Delete";del.addEventListener("click",()=>{reminders=reminders.filter(r=>r.id!==reminder.id);saveReminders();renderCalendar();renderReminderLists();showToast("Reminder deleted.");});actions.append(edit,del);row.append(details,actions);return row;
    }
    function renderReminderLists() {
        const selected=$("selectedDateReminders"), upcoming=$("upcomingReminders");selected.replaceChildren();upcoming.replaceChildren();
        $("selectedDateReminderTitle").textContent=`Reminders for ${new Date(`${selectedReminderDate}T12:00:00`).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}`;
        const todaySelected=reminders.filter(r=>dateKey(new Date(Number(r.timestamp)))===selectedReminderDate).sort((a,b)=>a.timestamp-b.timestamp);
        todaySelected.forEach(r=>selected.appendChild(renderReminderRow(r)));if(!todaySelected.length)selected.innerHTML='<p class="panel-subtitle">No reminders for this date.</p>';
        const upcomingItems=reminders.filter(r=>Number(r.timestamp)>=Date.now()&&!r.notified).sort((a,b)=>a.timestamp-b.timestamp).slice(0,8);upcomingItems.forEach(r=>upcoming.appendChild(renderReminderRow(r)));if(!upcomingItems.length)upcoming.innerHTML='<p class="panel-subtitle">No upcoming reminders.</p>';
    }
    function editReminder(reminder) {
        editingReminderId=reminder.id;const date=new Date(Number(reminder.timestamp));selectedReminderDate=dateKey(date);calendarCursor=new Date(date.getFullYear(),date.getMonth(),1);$("reminderEditor").hidden=false;$("reminderFormTitle").textContent="Edit reminder";$("reminderTitleInput").value=reminder.title;$("reminderDateInput").value=selectedReminderDate;
        let hour=date.getHours()%12;if(!hour)hour=12;$("reminderHour").value=String(hour);$("reminderMinute").value=String(date.getMinutes()).padStart(2,"0");$("reminderAmPm").value=date.getHours()>=12?"PM":"AM";$("reminderError").textContent="";renderCalendar();$("reminderTitleInput").focus();
    }
    function askNotificationPermissionThenCalendar() {
        const askedKey=`todoDaily_notificationPrompt_${email}`;
        if(localStorage.getItem(askedKey)==="yes" || !("Notification" in window) || Notification.permission!=="default") { openCalendar(); return; }
        openModal({title:"Reminder notifications",description:"Would you like TO DO Daily to ask your browser for notification permission? You can still use reminders without browser notifications.",returnToPanel:false,buttons:[
            {label:"Allow notifications",primary:true,action:()=>{localStorage.setItem(askedKey,"yes");closeModal();if("Notification" in window){try{const request=Notification.requestPermission();if(request&&typeof request.catch==="function")request.catch(()=>{});}catch{}}openCalendar();}},
            {label:"Not now",action:()=>{localStorage.setItem(askedKey,"yes");closeModal();openCalendar();}}
        ]});
    }
    $("openReminderCalendar").addEventListener("click",askNotificationPermissionThenCalendar);
    $("closeReminderCalendar").addEventListener("click",closeCalendar);
    $("reminderCalendarModal").addEventListener("click",event=>{if(event.target===$("reminderCalendarModal"))closeCalendar();});
    $("calendarPrev").addEventListener("click",()=>{calendarCursor.setMonth(calendarCursor.getMonth()-1);renderCalendar();});
    $("calendarNext").addEventListener("click",()=>{calendarCursor.setMonth(calendarCursor.getMonth()+1);renderCalendar();});
    $("cancelReminderEdit").addEventListener("click",()=>{$("reminderEditor").hidden=true;editingReminderId=null;$("reminderError").textContent="";});
    fillTimeSelects("reminderHour","reminderMinute",false);
    $("reminderForm").addEventListener("submit",event=>{
        event.preventDefault();const title=$("reminderTitleInput").value.trim();const dateValue=$("reminderDateInput").value;const stamp=dateValue?reminderDateTime(dateValue):new Date(NaN);
        if(!title){$("reminderError").textContent="Please enter a reminder title.";return;}
        if(!dateValue||Number.isNaN(stamp.getTime())){$("reminderError").textContent="Please choose a valid date and time.";return;}
        if(stamp.getTime()<=Date.now()&&editingReminderId===null){$("reminderError").textContent="Choose a time in the future.";return;}
        if(stamp.getTime()<=Date.now()&&editingReminderId!==null){$("reminderError").textContent="Choose a future date and time.";return;}
        const old=reminders.find(r=>r.id===editingReminderId);const item={id:editingReminderId||`r-${Date.now()}-${Math.random().toString(36).slice(2)}`,title,timestamp:stamp.getTime(),notified:false,missedNotified:false};
        if(old)reminders=reminders.map(r=>r.id===editingReminderId?item:r);else reminders.push(item);
        if(saveReminders()){selectedReminderDate=dateValue;calendarCursor=new Date(stamp.getFullYear(),stamp.getMonth(),1);$("reminderEditor").hidden=true;editingReminderId=null;renderCalendar();renderReminderLists();showToast("Reminder saved.","✓");}
    });
    function checkReminders() {
        const now=Date.now();let changed=false;
        for(const reminder of reminders){if(reminder.notified||reminder.missedNotified)continue;const when=Number(reminder.timestamp);if(when>now)continue;
            if(when>=reminderPageOpenedAt){reminder.notified=true;changed=true;notifyBrowser(`Reminder: ${reminder.title}`,"It's time for your reminder.",`reminder-${reminder.id}`);$("alertModalTitle").textContent=`Reminder: ${reminder.title}`;$("alertModalDescription").textContent="It's time for your reminder.";$("alertModalActions").replaceChildren();const close=document.createElement("button");close.type="button";close.className="btn btn-primary modal-action";close.textContent="Got it";close.addEventListener("click",()=>{$("alertModal").hidden=true;});$("alertModalActions").appendChild(close);$("alertModal").hidden=false;alertBeep();requestAnimationFrame(()=>close.focus());}
            else {reminder.missedNotified=true;reminder.notified=true;changed=true;notifyBrowser(`Missed reminder: ${reminder.title}`,"This reminder time passed while the app was closed.",`reminder-${reminder.id}`);showToast(`Missed reminder: ${reminder.title}`,"!",5000);}
        }
        if(changed){saveReminders();if(!$("reminderCalendarModal").hidden)renderReminderLists();}
    }
    loadReminders();renderReminderLists();setInterval(checkReminders,1000);

    // Daily Progress: every metric comes from the permanent daily log, not current task ticks.
    function renderDailyProgress() {
        const card=$("dailyProgressCard");if(!card)return;card.hidden=false;
        const log=readDailyLog(),dates=[];for(let i=6;i>=0;i--){const d=appNow();d.setHours(12,0,0,0);d.setDate(d.getDate()-i);dates.push(d);}
        const entries=dates.map(d=>log[dateKey(d)]||{completedTaskIds:[],total:0,planned:0}),counts=entries.map(countForDay),planned=entries.map(e=>Number(e.planned)||0),todayEntry=entries[6],todayCount=counts[6],todayPlanned=planned[6];
        const pct=todayPlanned?Math.min(100,Math.round(todayCount/todayPlanned*100)):0;
        $("dailyCompletedToday").textContent=todayCount;$("dailyPercentToday").textContent=`${pct}%`;$("dailyPercentFill").style.width=`${pct}%`;
        const yesterdayCount=counts[5],badge=$("dailyComparisonBadge");badge.className="comparison-badge";
        if(todayCount>yesterdayCount&&yesterdayCount===0){badge.classList.add("neutral");badge.textContent="New progress!";}else if(todayCount>yesterdayCount){badge.classList.add("up");badge.textContent=`▲ +${Math.round((todayCount-yesterdayCount)/yesterdayCount*100)}% vs yesterday`;}else if(todayCount<yesterdayCount){badge.classList.add("down");badge.textContent=`▼ -${Math.round((yesterdayCount-todayCount)/Math.max(1,yesterdayCount)*100)}% vs yesterday`;}else{badge.classList.add("neutral");badge.textContent="No change";}
        const type=$("dailyChartType").value||"bar",target=$("dailyChart"),labels=dates.map(d=>d.toLocaleDateString(undefined,{weekday:"short"}));
        if(type==="line") {renderProfessionalLine(target,dates.map((d,i)=>({label:labels[i],value:planned[i]?Math.round(counts[i]/planned[i]*100):0})),"Daily completion percentages for the last seven days");return;}
        if(type==="pie"||type==="donut"){
            const total=counts.reduce((a,b)=>a+b,0),r=38,circ=2*Math.PI*r;let offset=0,angle=-Math.PI/2;
            const arcs=counts.map((v,i)=>{if(!v||!total)return "";if(type==="pie"){const next=angle+v/total*Math.PI*2,x1=60+r*Math.cos(angle),y1=60+r*Math.sin(angle),x2=60+r*Math.cos(next),y2=60+r*Math.sin(next),large=next-angle>Math.PI?1:0;const path=total===v?`<circle cx="60" cy="60" r="${r}" fill="${dayColors[i]}"/>`:`<path d="M60 60 L${x1} ${y1} A${r} ${r} 0 ${large} 1 ${x2} ${y2} Z" fill="${dayColors[i]}"/>`;angle=next;return path;}const len=v/total*circ,el=`<circle cx="60" cy="60" r="${r}" fill="none" stroke="${dayColors[i]}" stroke-width="14" stroke-dasharray="${len} ${circ-len}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"/>`;offset+=len;return el;}).join("");
            target.innerHTML=`<div class="daily-pie-wrap"><svg viewBox="0 0 120 120" role="img" aria-label="Last seven days completion ${type} chart">${arcs}${type==='donut'?`<text x="60" y="57" text-anchor="middle" class="donut-center-value">${total}</text><text x="60" y="69" text-anchor="middle" class="donut-center-label">done</text>`:""}</svg><div class="daily-pie-legend">${labels.map((l,i)=>`<span><i style="background:${dayColors[i]}"></i>${l}: ${counts[i]}</span>`).join("")}</div></div>`;return;
        }
        // Bar Chart: empty full-height track is the uncompleted share; filled height is done/planned.
        target.innerHTML=`<div class="daily-bars">${counts.map((v,i)=>{const p=planned[i],height=p?Math.min(100,v/p*100):0;return `<div class="daily-bar-col"><strong>${v}/${p}</strong><div class="daily-bar-track" aria-label="${labels[i]} ${v} of ${p} completed"><i class="${i===6?'is-today':''}" style="height:${height}%"></i></div><small>${labels[i]}</small></div>`;}).join("")}</div>`;
    }
    $("dailyChartType").value=localStorage.getItem(dailyChartKey)||"bar";if(!["bar","line","pie","donut"].includes($("dailyChartType").value))$("dailyChartType").value="bar";
    $("dailyChartType").addEventListener("change",()=>{localStorage.setItem(dailyChartKey,$("dailyChartType").value);renderDailyProgress();});

    // Tasks
    function saveTasks() {
        try {
            localStorage.setItem(activeListKey(), JSON.stringify(tasks));
            taskError.textContent = "";
            return true;
        } catch {
            taskError.textContent = "Could not save tasks. Check your browser storage.";
            return false;
        }
    }
    function loadTasks() {
        try {
            const saved = JSON.parse(localStorage.getItem(activeListKey()) || "[]");
            tasks = Array.isArray(saved) ? saved.filter(task =>
                task && typeof task.id === "string" && typeof task.text === "string" && typeof task.completed === "boolean"
            ).map(task => ({ ...task })) : [];
        } catch { tasks = []; }
    }
    // Daily Reset: local-calendar date check on load and every 30 seconds.
    const lastResetKey=`todoDaily_lastResetDate_${email}`;
    // Weekday and weekend lists now reset together with the daily list at 4 AM (see rolloverDaily).
    function resetWeekdayTasksForToday() {
        const today=dateKey(appNow()), resetKey=`${lastResetKey}_${todayId}`;
        if(dayIds.includes(todayId)&&localStorage.getItem(resetKey)!==today)localStorage.setItem(resetKey,today);
        return false;
    }
    // Daily rollover (4 AM): untick the Daily Progress list, remove one-day tasks, and hand unfinished tasks to the chat assistant.
    function rolloverDaily(force=false) {
        const today=dateKey(appNow()), last=localStorage.getItem(lastResetKey);
        if(!last){localStorage.setItem(lastResetKey,today);return false;}
        if(last===today)return false;
        const list=readTaskArray(dailyStorageKey), keep=[], missed=[];
        list.forEach(task=>{
            const createdToday=task.oneDay&&task.day===today&&!force;
            if(createdToday){keep.push(task);return;}
            if(!task.completed)missed.push(task);
            if(task.oneDay)return;
            if(task.completed){task.completed=false;delete task.completedAt;}
            keep.push(task);
        });
        try{localStorage.setItem(dailyStorageKey,JSON.stringify(keep));}catch{return false;}
        localStorage.setItem(lastResetKey,today);
        // The weekday or weekend list of the cycle that just ended: ask about what was left, then untick every
        // weekday/weekend list so each task starts the new cycle fresh. Completion history stays in the daily log.
        const endedDay=dayIds[(new Date(`${last}T12:00:00`).getDay()+6)%7];
        const endedKey=`${weekTasksKey}_${endedDay}`;
        readTaskArray(endedKey).forEach(task=>{if(!task.completed&&(!task.onDate||task.onDate===last))missed.push(task);});
        dayIds.forEach(d=>{
            const key=`${weekTasksKey}_${d}`,items=readTaskArray(key);let changed=false;
            items.forEach(task=>{if(task.completed){task.completed=false;delete task.completedAt;changed=true;}});
            if(changed)writeJson(key,items);
            localStorage.setItem(`${lastResetKey}_${d}`,today);
        });
        // Only the cycle that just ended is asked about. Older unanswered questions are dropped.
        writeJson(missedKey,readMissed().filter(m=>m.reason!==null||m.day>=last));
        queueMissed(missed,last);
        askNextMissed();
        updatePlannedCount();
        return true;
    }
    function resetForNewDay(showToastAfter=true) {
        if(selectedView==='daily'){
            const rolled=rolloverDaily();
            if(rolled){loadTasks();renderTasks();if(showToastAfter)showToast(`New day, ${username}! Your tasks are fresh again. Let's go! 💪`,"💪",4500);}
            return rolled;
        }
        const now=appNow(),today=dateKey(now),resetKey=selectedView==='daily'?lastResetKey:`${lastResetKey}_${selectedDay}`;
        if(selectedView!=='daily' && todayId!==selectedDay)return false;
        const last=localStorage.getItem(resetKey);
        if(!last){localStorage.setItem(resetKey,today);updatePlannedCount();return false;}
        if(last===today)return false;
        let changed=false;
        localStorage.setItem(resetKey,today);
        updatePlannedCount();
        renderTasks();
        if(showToastAfter)showToast(`New day, ${username}! Your tasks are fresh again. Let's go! 💪`,"💪",4500);
        return true;
    }
    function positionAddBar() {
        const previousRect = addWrap.getBoundingClientRect();
        if (tasks.length === 0) panel.insertBefore(addWrap, toolbar);
        else panel.insertBefore(addWrap, $("dailyTaskBox") || panel.querySelector(".list-footer"));
        const nextRect = addWrap.getBoundingClientRect();
        if (previousRect.width && nextRect.width && Math.abs(previousRect.top - nextRect.top) > 1) {
            addWrap.animate([
                { transform: `translateY(${previousRect.top - nextRect.top}px)` },
                { transform: "translateY(0)" }
            ], { duration: 300, easing: "ease-out" });
        }
    }
    function renderTasks() {
        const total = tasks.length;
        const completed = tasks.filter(task => task.completed).length;
        const remaining = total - completed;
        const percentage = total ? Math.round(completed / total * 100) : 0;
        $("totalStat").textContent = total;
        $("remainingStat").textContent = remaining;
        $("completedStat").textContent = percentage;
        $("taskCount").textContent = `${remaining} ${remaining === 1 ? "task" : "tasks"} left`;
        $("progressLabel").textContent = `${percentage}% completed`;
        $("progressFill").style.width = `${percentage}%`;
        $("progressTrack").setAttribute("aria-valuenow", percentage);
        $("allFilterCount").textContent = total;
        $("activeFilterCount").textContent = remaining;
        $("completedFilterCount").textContent = completed;
        $("clearCompleted").disabled = completed === 0;
        document.querySelectorAll("[data-filter]").forEach(button => {
            const active = button.dataset.filter === filter;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        const ordered = [...tasks.filter(task => !task.completed), ...tasks.filter(task => task.completed)];
        const visible = ordered.filter(task => filter === "active" ? !task.completed : filter === "completed" ? task.completed : true);
        const list = taskListElement;
        const planList = $("planTaskList");
        const previousRects = new Map([...list.children, ...(planList ? planList.children : [])].map(item => [item.dataset.taskId, item.getBoundingClientRect()]));
        list.replaceChildren(); if (planList) planList.replaceChildren();
        visible.forEach(task => {
            const li = document.createElement("li");
            li.className = "task-item";
            li.dataset.taskId = task.id;
            if (task.completed) li.classList.add("completed");
            const check = document.createElement("button");
            check.type = "button";
            check.className = "task-check";
            check.textContent = task.completed ? "✔" : "";
            check.setAttribute("aria-pressed", String(task.completed));
            check.setAttribute("aria-label", task.completed ? `Mark ${task.text} active` : `Complete ${task.text}`);
            const copy = document.createElement("div");
            copy.className = "task-copy";
            const text = document.createElement("span");
            text.className = "task-text";
            text.textContent = task.text;
            copy.appendChild(text);
            if (task.onDate) { const once = document.createElement("small"); once.className = "task-once-badge"; once.textContent = `One time · ${niceDate(task.onDate)}`; copy.appendChild(once); }
            if (Number.isFinite(Number(task.scheduledAt))) {
                const timerBadge = document.createElement("small"); timerBadge.className="task-time-badge"; timerBadge.innerHTML=ALARM_SVG;timerBadge.append(document.createTextNode(` ${timeLabel(new Date(Number(task.scheduledAt)))}`)); copy.appendChild(timerBadge);
                if (Number(task.scheduledAt) > Date.now() && new Date(Number(task.scheduledAt)).toDateString() !== new Date().toDateString()) { const tomorrowNote=document.createElement("small"); tomorrowNote.className="task-reset-countdown"; tomorrowNote.textContent=`Set for tomorrow, ${timeLabel(new Date(Number(task.scheduledAt)))}`; copy.appendChild(tomorrowNote); }
            }

            if (task.alarm && Number.isInteger(task.alarm.hour) && Number.isInteger(task.alarm.minute)) {
                const alarmBadge=document.createElement("small");alarmBadge.className="task-time-badge task-alarm-badge";alarmBadge.innerHTML=ALARM_SVG;alarmBadge.append(document.createTextNode(` ${formatAlarmTime(task.alarm)}${task.alarm.repeatDaily?" · Daily":""}`));copy.appendChild(alarmBadge);
            }
            const alarmButton=document.createElement("button");alarmButton.type="button";alarmButton.className="task-alarm-button"+(task.alarm?" has-alarm":"");alarmButton.innerHTML=ALARM_SVG;alarmButton.setAttribute("aria-label",`Set alarm for ${task.text}`);alarmButton.title="Set or change alarm";alarmButton.addEventListener("click",()=>openAlarmEditor(task.id));
            const remove = document.createElement("button");
            remove.type = "button";
            remove.className = "delete-task";
            remove.textContent = "✖";
            remove.setAttribute("aria-label", `Delete ${task.text}`);
            check.addEventListener("click", () => toggleTask(task.id));
            text.addEventListener("click", () => toggleTask(task.id));
            remove.addEventListener("click", () => deleteTask(task.id, li));
            li.append(check, copy, alarmButton, remove);
            (planList && selectedView === "daily" && task.oneDay ? planList : list).appendChild(li);
            const old = previousRects.get(task.id);
            if (old) {
                const next = li.getBoundingClientRect();
                const deltaY = old.top - next.top;
                if (Math.abs(deltaY) > 1) li.animate([{ transform: `translateY(${deltaY}px)` }, { transform: "translateY(0)" }], { duration: 260, easing: "ease-out" });
            }
        });
        positionAddBar();
        $("emptyState").hidden = visible.length !== 0;
        if (total === 0) {
            $("emptyTitle").textContent = "A fresh start.";
            $("emptyDescription").textContent = "Add your first task and make today count.";
        } else if (visible.length === 0 && filter === "active") {
            $("emptyTitle").textContent = "All caught up!";
            $("emptyDescription").textContent = "No active tasks. Enjoy your progress.";
        } else if (visible.length === 0 && filter === "completed") {
            $("emptyTitle").textContent = "Nothing completed yet.";
            $("emptyDescription").textContent = "Complete a task and it will show up here.";
        }
        if (selectedView !== 'daily' && total === 0 && filter === 'all') {
            $('emptyTitle').textContent = `No tasks for ${dayNames[selectedDay]} yet.`;
            $('emptyDescription').textContent = `Add your first task for ${dayNames[selectedDay]}!`;
        }
        if (selectedView !== 'daily') {
            const dayPct = total ? Math.round(completed / total * 100) : 0;
            $('selectedDaySummaryText').textContent = `${completed}/${total} tasks completed · ${dayPct}%`;
            $('selectedDaySummaryFill').style.width = `${dayPct}%`;
        }
        $('taskCount').textContent = selectedView === 'daily' ? `${remaining} ${remaining === 1 ? 'task' : 'tasks'} left` : `${dayNames[selectedDay]} · ${remaining} left`;
        $('footerSummary').textContent = total ? `${completed} of ${total} tasks completed.` : (selectedView === 'daily' ? 'Nothing on the list just yet.' : `No tasks for ${dayNames[selectedDay]} yet.`);
        updatePlannedCount();
        renderWeeklyProgress();
        renderDailyProgress();
    }
    function toggleTask(id) {
        const task = tasks.find(item => item.id === id);
        if (!task) return;
        const wasCompleted = task.completed;
        const oldCompletedAt = task.completedAt;
        const oldTimeNotified = task.timeNotified;
        const oldAlarmCancelledDate = task.alarmCancelledDate;
        task.completed = !task.completed;
        if (task.completed) { task.completedAt = Date.now(); if (Number.isFinite(Number(task.scheduledAt))) task.timeNotified = true; if(task.alarm)task.alarmCancelledDate=dateKey(new Date()); }
        else delete task.completedAt;
        if (!saveTasks()) {
            task.completed = wasCompleted;
            if (oldCompletedAt === undefined) delete task.completedAt;
            else task.completedAt = oldCompletedAt;
            if (oldTimeNotified === undefined) delete task.timeNotified; else task.timeNotified = oldTimeNotified;
            if (oldAlarmCancelledDate === undefined) delete task.alarmCancelledDate; else task.alarmCancelledDate = oldAlarmCancelledDate;
            return;
        }
        recordDailyCompletion(task, task.completed);
        renderTasks();
        if (task.completed) showPraise(task);
    }
    function deleteTask(id, element) {
        if (element.classList.contains("removing")) return;
        element.classList.add("removing");
        setTimeout(() => {
            const previous = tasks;
            const deleting = tasks.find(task => task.id === id);
            tasks = tasks.filter(task => task.id !== id);
            if (!saveTasks()) tasks = previous;
            else if (deleting?.completed) recordDailyCompletion(deleting, false);
            renderTasks();
        }, 220);
    }
    taskForm.addEventListener("submit", event => {
        event.preventDefault();
        const text = taskInput.value.trim();
        if (!text) {
            taskError.textContent = "Please enter a task first.";
            taskInput.focus();
            return;
        }
        if (text.length > 200) {
            taskError.textContent = "Tasks can have up to 200 characters.";
            return;
        }
        taskError.textContent = "";
        const id = window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const newTask = { id, text, completed: false };
        if (!$("taskTimeOptions").hidden) {
            const schedule = getTaskSchedule(); newTask.scheduledAt = schedule.scheduledAt; newTask.timeNotified = false;
            $("taskTomorrowNote").textContent = schedule.tomorrow ? `Set for tomorrow, ${schedule.label}` : (schedule.dayName && new Date(schedule.scheduledAt).toDateString()!==new Date().toDateString() ? `Set for ${schedule.dayName}, ${schedule.label}` : `Reminder set for ${schedule.label}`);
        }
        tasks.push(newTask);
        if (!saveTasks()) { tasks.pop(); return; }
        filter = "all";
        renderTasks();
        taskInput.value = "";
        $("taskTimeOptions").hidden = true; $("taskTimeToggle").setAttribute("aria-expanded", "false");
        fillTimeSelects("taskHour", "taskMinute", true);
        taskInput.focus();
    });
    taskInput.addEventListener("input", () => { taskError.textContent = ""; });

    // Daily Task: a plan for today only. It sits in the Daily Progress list and is removed at the 4 AM rollover.
    const dailyBox = document.createElement("div");
    dailyBox.className = "daily-task-box";
    dailyBox.id = "dailyTaskBox";
    dailyBox.hidden = selectedView !== "daily";
    dailyBox.innerHTML = `
        <button type="button" class="daily-task-toggle" id="dailyTaskToggle" aria-expanded="false" aria-controls="dailyTaskBody"><span class="daily-task-label">Daily Task</span><span class="daily-task-caret" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></button>
        <div class="daily-task-body" id="dailyTaskBody" aria-hidden="true" inert>
            <div class="daily-task-inner">
                <form id="dailyTaskForm" class="daily-task-form" novalidate>
                    <label for="dailyTaskInput">What's your plan?</label>
                    <div class="daily-task-row"><input id="dailyTaskInput" type="text" maxlength="200" placeholder="Type your plan for today" autocomplete="off"><button class="btn btn-primary btn-small" type="submit">Add</button></div>
                    <p id="dailyTaskError" class="field-error" role="alert"></p>
                </form>
            </div>
        </div>
        <ul class="task-list plan-task-list" id="planTaskList" aria-label="Today's plan"></ul>`;
    panel.insertBefore(dailyBox, panel.querySelector(".list-footer"));
    $("dailyTaskToggle").addEventListener("click", () => {
        const open = dailyBox.classList.toggle("open");
        $("dailyTaskToggle").setAttribute("aria-expanded", String(open));
        $("dailyTaskBody").setAttribute("aria-hidden", String(!open));
        $("dailyTaskBody").inert = !open;
        if (open) setTimeout(() => $("dailyTaskInput").focus({ preventScroll: true }), 280);
    });
    $("dailyTaskInput").addEventListener("input", () => { $("dailyTaskError").textContent = ""; });
    $("dailyTaskForm").addEventListener("submit", event => {
        event.preventDefault();
        const input = $("dailyTaskInput");
        const text = input.value.trim().replace(/\s+/g, " ");
        if (!text) { $("dailyTaskError").textContent = "Please type your plan first."; input.focus({ preventScroll: true }); return; }
        if (selectedView !== "daily") return;
        const id = window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        tasks.push({ id, text, completed: false, oneDay: true, day: dateKey(appNow()) });
        if (!saveTasks()) { tasks.pop(); return; }
        filter = "all";
        renderTasks();
        input.value = "";
        input.focus({ preventScroll: true });
        showToast("Added to your plan for today.", "✓", 2200);
    });

    // Chat assistant: asks why a task was missed after the 4 AM rollover and keeps the whole history.
    let chatUi = null;
    const makeId = () => window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    function readJson(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v ?? fallback; } catch { return fallback; } }
    function writeJson(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
    function readMissed() { const v = readJson(missedKey, []); return Array.isArray(v) ? v.filter(m => m && typeof m.id === "string" && typeof m.text === "string") : []; }
    function readChat() { const v = readJson(chatKey, []); return Array.isArray(v) ? v.filter(m => m && (m.role === "bot" || m.role === "user") && typeof m.text === "string") : []; }
    function readChatState() { const v = readJson(chatStateKey, {}); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
    function dayWord(day) {
        const y = appNow(); y.setDate(y.getDate() - 1);
        if (day === dateKey(y)) return "yesterday";
        if (day === dateKey(appNow())) return "today";
        return "on " + new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
    }
    function queueMissed(items, day) {
        if (!items.length) return;
        const list = readMissed();
        items.forEach(task => {
            const id = `${task.id}:${day}`;
            if (!list.some(m => m.id === id)) list.push({ id, text: task.text, day, oneDay: !!task.oneDay, asked: false, reason: null });
        });
        writeJson(missedKey, list.slice(-100));
    }
    function unansweredCount() { return readMissed().filter(m => m.reason === null).length; }
    function addChatMessage(role, text, extra) {
        const list = readChat();
        const id = makeId();
        list.push({ id, role, text, ts: Date.now(), ...(extra || {}) });
        writeJson(chatKey, list.slice(-200));
        refreshChat();
        return id;
    }
    let lastAdded = null;
    let createdRefs = [], currentUserMsgId = null, editReplace = null;
    const POSITION_WORDS = { first: 1, "1st": 1, one: 1, top: "top", second: 2, "2nd": 2, two: 2, third: 3, "3rd": 3, three: 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5, last: "bottom", bottom: "bottom", end: "bottom" };
    function positionFrom(word) {
        const w = String(word).toLowerCase();
        if (w in POSITION_WORDS) return POSITION_WORDS[w];
        const n = parseInt(w, 10);
        return Number.isInteger(n) && n > 0 ? n : null;
    }
    const POS_TOKEN = "(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|top|last|bottom|end)";
    function updateChatMessage(id, patch) {
        const list = readChat().map(m => m.id === id ? { ...m, ...patch } : m);
        writeJson(chatKey, list);
    }
    const LIST_CHOICES = [{ label: "Daily Progress", list: "daily" }, { label: "Today's plan", list: "today" }, { label: "Weekdays", list: "weekdays" }, { label: "Weekend", list: "weekend" }];
    const LIST_LABELS = { daily: "Daily Progress", weekdays: "Weekdays (Mon–Fri)", weekend: "Weekend" };

    // ---- Scheduling words: weekday, every weekday, every day, one-time, this/next, tomorrow ----
    const DAY_WORDS = { mon: "mon", monday: "mon", tue: "tue", tues: "tue", tuesday: "tue", wed: "wed", wednesday: "wed", thu: "thu", thur: "thu", thurs: "thu", thursday: "thu", fri: "fri", friday: "fri", sat: "sat", saturday: "sat", sun: "sun", sunday: "sun" };
    const DAY_RE = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)";
    const DLIST_RE = DAY_RE + "(?:\\s*(?:,|and|&)\\s*" + DAY_RE + ")*";
    const dayIdFromWord = w => DAY_WORDS[String(w).toLowerCase()] || null;
    const daysIn = s => [...new Set((String(s).toLowerCase().match(new RegExp("\\b" + DAY_RE + "\\b", "g")) || []).map(dayIdFromWord))];
    // Reliable date maths (never done by the AI): the date of a weekday for "this", "next" or "tomorrow".
    function resolveOnDate(dayId, week) {
        const base = appNow(); base.setHours(12, 0, 0, 0);
        const todayIdx = (base.getDay() + 6) % 7, target = dayIds.indexOf(dayId);
        let add = (target - todayIdx + 7) % 7;
        if (week === "next") add = (7 - todayIdx) + target;
        else if (week === "tomorrow") { const t = (todayIdx + 1) % 7; add = target === t ? 1 : add; }
        base.setDate(base.getDate() + add);
        return dateKey(base);
    }
    const niceDate = key => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "short" });
    // A task title must never end (or start) with a leftover connecting word such as "to"/"on"/"for" from "add X to Friday".
    function tidyTaskText(t) {
        let x = String(t || "").trim();
        for (let i = 0; i < 3; i++) x = x.replace(/[\s,;:]+(?:to|too|on|onto|into|for|in|at|by|and)\s*$/i, "").replace(/^(?:to|on|for)\s+(?=\S)/i, "").trim();
        return x;
    }
    function parseSchedule(body) {
        let text = " " + body + " ", once = false, recurring = false, week = null, days = [], daily = false, today = false;
        const take = (re, fn) => { text = text.replace(re, (...m) => { fn(m); return " "; }); };
        take(/\s(?:,\s*)?not\s+(?:every|each)\s+\w+/i, () => { once = true; });
        take(/\s(?:,\s*)?(?:only|just once|one[\s-]?time|once)(?=[\s,.!?]|$)/i, () => { once = true; });
        take(/\s(?:for\s+)?(?:every\s?day|each day|daily|everyday)(?=[\s,.!?]|$)/i, () => { daily = true; });
        take(/\s(?:for\s+|on\s+)?(?:every\s+|each\s+)?week\s?days?(?=[\s,.!?]|$)/i, () => { days = ["mon", "tue", "wed", "thu", "fri"]; recurring = true; });
        take(/\s(?:this|next)\s+weekend(?=[\s,.!?]|$)/i, m => { days = ["sat", "sun"]; week = /next/i.test(m[0]) ? "next" : "this"; });
        take(/\s(?:for\s+|on\s+)?(?:every\s+|each\s+)?weekends?(?=[\s,.!?]|$)/i, () => { days = ["sat", "sun"]; recurring = true; });
        take(new RegExp("\\s(?:on\\s+|for\\s+)?(?:every|each)\\s+(" + DLIST_RE + ")(?=[\\s,.!?]|$)", "i"), m => { days.push(...daysIn(m[1])); recurring = true; });
        take(/\s(?:on\s+|for\s+)?((?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)s)(?=[\s,.!?]|$)/i, m => { days.push(...daysIn(m[1].slice(0, -1))); recurring = true; });
        take(/\s(?:,\s*)?(?:every|each)\s+week(?=[\s,.!?]|$)|\s(?:,\s*)?weekly(?=[\s,.!?]|$)/i, () => { recurring = true; });
        take(new RegExp("\\s(?:on\\s+|for\\s+)?(this|next)\\s+(" + DAY_RE + ")(?=[\\s,.!?]|$)", "i"), m => { days.push(...daysIn(m[2])); week = m[1].toLowerCase(); });
        take(new RegExp("\\s(?:on|for|by)\\s+(" + DLIST_RE + ")(?=[\\s,.!?]|$)", "i"), m => { days.push(...daysIn(m[1])); });
        take(/\s(?:for\s+)?tomorrow(?=[\s,.!?]|$)/i, () => { const t = appNow(); t.setDate(t.getDate() + 1); days.push(dayIds[(t.getDay() + 6) % 7]); week = "tomorrow"; });
        take(/\s(?:for\s+)?today(?=[\s,.!?]|$)/i, () => { today = true; });
        take(new RegExp("\\s(" + DLIST_RE + ")\\s*$", "i"), m => { days.push(...daysIn(m[1])); });
        days = [...new Set(days)];
        if (!daily && !today && !days.length) return null;
        let cleaned = text.trim().replace(/[\s,;]+$/, "").replace(/\s+(?:on|for|to|in|at|by|every|each|this|next)\s*$/i, "").replace(/\s{2,}/g, " ").trim();
        if (!cleaned) return null;
        if (today) return { text: cleaned, sched: { kind: "today" } };
        if (daily) return { text: cleaned, sched: { kind: "daily" } };
        return { text: cleaned, sched: { kind: "days", days, recurrence: recurring && !once ? "weekly" : "once", week } };
    }
    function scheduleToAction(sched) {
        if (!sched) return {};
        if (sched.kind === "daily") return { list: "daily" };
        if (sched.kind === "today") return { list: "today" };
        return { days: sched.days, recurrence: sched.recurrence, week: sched.week || undefined };
    }
    // One-time tasks that are in the past are removed at the start of a new day. Unfinished ones are asked about.
    function purgeExpiredOneTime() {
        const today = dateKey(appNow()); let changed = false;
        dayIds.forEach(d => {
            const key = `${weekTasksKey}_${d}`, list = readTaskArray(key);
            const old = list.filter(t => t.onDate && t.onDate < today);
            if (!old.length) return;
            const yest = appNow(); yest.setDate(yest.getDate() - 1);
            old.filter(t => !t.completed && t.onDate === dateKey(yest)).forEach(t => queueMissed([t], t.onDate));
            if (writeJson(key, list.filter(t => !(t.onDate && t.onDate < today)))) changed = true;
        });
        if (changed) { askNextMissed(); if (selectedView !== "daily") { storageKey = activeListKey(); loadTasks(); renderTasks(); } }
    }
    // After a reason: first the feedback, then "Would you like to reschedule it?". Nothing changes unless the user agrees and names a day.
    function setFlow(flow) { const s = readChatState(); if (flow) s.rf = { ...flow, ts: Date.now() }; else delete s.rf; writeJson(chatStateKey, s); }
    function offerReschedule(missed) {
        const list = readChat();
        list.push({ id: makeId(), role: "bot", text: "Would you like to reschedule it?", ts: Date.now(),
            choices: [{ label: "Reschedule", list: "rs" }, { label: "Cancel", list: "cancel" }], reschedule: { task: missed.text } });
        writeJson(chatKey, list.slice(-200));
        setFlow({ task: missed.text, stage: "confirm" });
        refreshChat();
    }
    function askRescheduleDay(task) {
        const options = [{ label: "Daily task", list: "when:daily" }, { label: "Today", list: "when:today" }];
        for (let i = 1; i <= 6; i++) {
            const d = appNow(); d.setDate(d.getDate() + i);
            const id = dayIds[(d.getDay() + 6) % 7];
            options.push({ label: i === 1 ? "Tomorrow" : d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }), list: `when:${id}:${i === 1 ? "tomorrow" : "-"}` });
        }
        options.push({ label: "Cancel", list: "cancel" });
        const list = readChat();
        list.push({ id: makeId(), role: "bot", text: "Which day should I move it to? Tap one, or type a day like \u201cSunday\u201d, \u201ctomorrow\u201d or \u201cdaily task\u201d.", ts: Date.now(), choices: options, reschedule: { task } });
        writeJson(chatKey, list.slice(-200));
        setFlow({ task, stage: "day" });
        refreshChat();
    }
    function cancelReschedule() {
        setFlow(null);
        addChatMessage("bot", "Okay, cancelled. I won't reschedule it. Please try to finish it next time. \uD83D\uDCAA");
        askNextMissed();
    }
    function finishReschedule(task, sched) {
        setFlow(null);
        const notes = applyChatActions([{ type: "add_task", text: task, ...scheduleToAction(sched) }]);
        addChatMessage("bot", notes.length ? `Done! \uD83C\uDF89\n${notes.map(n => "\u2713 " + n).join("\n")}` : "I couldn't reschedule that. Please try again.");
        askNextMissed();
    }
    function parseWhen(text) {
        const body = text.trim().replace(/[.!?]+$/, "").replace(/^(?:please\s+)?(?:move it |put it |add it |make it |reschedule it |schedule it )?(?:to|on|for|as|in)?\s*(?:the\s+)?/i, "");
        const parsed = parseSchedule("task on " + body);
        return parsed ? parsed.sched : null;
    }
    // Typed answers while the Reschedule question is open. Returns true when the message was used.
    async function handleRescheduleText(text) {
        const flow = readChatState().rf;
        if (!flow || Date.now() - (flow.ts || 0) > 6 * 3600 * 1000) return false;
        const t = text.trim();
        const answerLike = t.length < 60 && (looksLikeReason(t) || /^(?:please\s+)?(?:move|put|reschedule|schedule|add|make)\s+(?:it|that|this)\b/i.test(t));
        if (!answerLike) return false;   // a command or a question is handled normally
        if (t.length <= 25 && /^(?:no|nope|nah|cancel|never mind|nevermind|leave it|skip|don'?t)\b/i.test(t)) { cancelReschedule(); return true; }
        const sched = parseWhen(t);
        if (sched) { finishReschedule(flow.task, sched); return true; }
        if (flow.stage === "confirm") {
            if (/^(?:yes|yeah|yep|yup|ok|okay|sure|reschedule|please|do it|go ahead)\b/i.test(t)) { askRescheduleDay(flow.task); return true; }
            return false;
        }
        addChatMessage("bot", "Which day should I add it to? Say a day like \u201cSunday\u201d, \u201ctomorrow\u201d, \u201ctoday\u201d or \u201cdaily task\u201d, or say cancel."); return true;
        return false;
    }
    function chooseReschedule(message, choice) {
        updateChatMessage(message.id, { chosen: choice.list });
        const task = message.reschedule.task;
        if (choice.list === "cancel") { cancelReschedule(); return; }
        if (choice.list === "rs") { askRescheduleDay(task); return; }
        const [, dayId, week] = choice.list.split(":");
        if (dayId === "daily") finishReschedule(task, { kind: "daily" });
        else if (dayId === "today") finishReschedule(task, { kind: "today" });
        else finishReschedule(task, { kind: "days", days: [dayId], recurrence: "once", week: week === "tomorrow" ? "tomorrow" : null });
    }
    function askWhereToAdd(taskText, lead, position) {
        const list = readChat(), msgId = makeId();
        list.push({ id: msgId, role: "bot", text: lead || `Where should I add “${taskText}”? You can tap a button or just type the day or list.`, ts: Date.now(), choices: LIST_CHOICES, task: taskText, position: position ?? null, userMsgId: currentUserMsgId, replace: editReplace });
        editReplace = null;
        writeJson(chatKey, list.slice(-200));
        setDst({ intent: "add_task", awaiting: "where", msgId, tries: 0 });
        refreshChat();
    }
    function chooseList(message, choice) { completeAdd(message, choice.list, { list: choice.list }); }
    function completeAdd(message, chosenLabel, where) {
        setDst(null);
        updateChatMessage(message.id, { chosen: chosenLabel });
        createdRefs = [];
        const notes = applyChatActions([{ type: "add_task", text: message.task, position: message.position, ...where }]);
        if (createdRefs.length && message.userMsgId) {
            const owner = readChat().find(m => m.id === message.userMsgId);
            updateChatMessage(message.userMsgId, { created: [...((owner && owner.created) || []), ...createdRefs] });
            if (message.replace && message.replace.length) removeMatch({ refs: message.replace, text: "" });
        }
        addChatMessage("bot", notes.length ? notes.map(n => "✓ " + n).join("\n") : "I couldn't add that. Please try again.");
    }
    // English commands like "add this task drink 5 liters of water in daily progress"
    function parseAddCommand(text) {
        const m = text.trim().match(/^(?:please\s+)?(?:add|create|put)\s+(?:this\s+|a\s+|new\s+|the\s+)*(?:task\s*)?[:\-,]?\s*(.+)$/i);
        const LISTP = "daily progress|today'?s plan|plan for today|my plan for today|my plan|daily task|daily|week ?days?|weekend";
        const mid = text.trim().match(new RegExp("^(?:please\\s+)?(?:add|create|put)\\s+(?:this\\s+|the\\s+|a\\s+|new\\s+)*(?:tasks?\\s+)?(?:to|in|into|under|on)\\s+(?:the\\s+)?(" + LISTP + ")\\s*[,:\\-]?\\s*(?:(?:that|saying|called|named)\\s+)?(?:i\\s+(?:want|need|have|should|must|wanna|am going)\\s+to\\s+|to\\s+)?(.+)$", "i"));
        if (mid) return parseAddCommand(`add task ${mid[2].trim()} in ${mid[1]}`);
        if (!m) return null;
        let body = m[1].trim().replace(/[.!]+$/, ""), list = null, position = null;
        for (let pass = 0; pass < 3; pass++) {
            let t = !list && body.match(/\s*(?:,\s*)?(?:in|to|into|under|on)\s+(?:the\s+)?(daily progress|today'?s plan|plan for today|my plan for today|my plan|daily task|daily|week ?days?|weekend)\s*$/i);
            if (t) { const w = t[1].toLowerCase(); list = /plan|daily task/.test(w) ? "today" : w.startsWith("daily") ? "daily" : w.startsWith("weekend") ? "weekend" : "weekdays"; body = body.slice(0, t.index).trim(); continue; }
            t = position === null && (body.match(new RegExp("\\s*(?:,\\s*)?(?:at|as|in|on|to)?\\s*(?:the\\s+)?" + POS_TOKEN + "\\s+(?:position|place|spot)\\s*$", "i")) || body.match(new RegExp("\\s*(?:,\\s*)?(?:at|as|on|to)\\s+(?:the\\s+)?" + POS_TOKEN + "\\s*$", "i")) || body.match(/\s*(?:,\s*)?(?:at\s+|in\s+)?position\s+(\d+)\s*$/i));
            if (t) { position = positionFrom(t[1]); body = body.slice(0, t.index).trim(); continue; }
            break;
        }
        body = body.replace(/^(?:task\s*)/i, "").trim();
        const parsed = parseSchedule(body);
        let sched = null;
        if (parsed) { body = parsed.text; sched = parsed.sched; if (sched.kind === "daily" && !list) list = "daily"; if (sched.kind === "today" && !list) list = "today"; }
        body = tidyTaskText(body);
        if (!body || body.length > 200) return null;
        return { text: body, list, position, sched: sched && sched.kind === "days" ? sched : null };
    }
    // "first position", "move it to the top", "move milk to 2nd position"
    function parseMoveCommand(text) {
        const t = text.trim().replace(/[.!]+$/, "");
        let m = t.match(new RegExp("^(?:please\\s+)?(?:(?:put|move|make|add|place|set|change|changes|shift|send)\\s+(?:it|that|this|the task)?\\s*)?(?:at|in|to|as|on)?\\s*(?:the\\s+)?" + POS_TOKEN + "(?:\\s+(?:position|place|spot))?$", "i"));
        if (m && lastAdded) return { text: lastAdded.text, list: lastAdded.list, position: positionFrom(m[1]) };
        m = t.match(/^(?:please\s+)?(?:at|in|to|as)?\s*position\s+(\d+)$/i);
        if (m && lastAdded) return { text: lastAdded.text, list: lastAdded.list, position: positionFrom(m[1]) };
        m = t.match(new RegExp("^(?:please\\s+)?move\\s+(.+?)\\s+(?:to|at)\\s+(?:the\\s+)?" + POS_TOKEN + "(?:\\s+(?:position|place|spot))?$", "i"));
        if (m) return { text: m[1].trim(), list: null, position: positionFrom(m[2]) };
        return null;
    }
    function askNextMissed() {
        const state = readChatState(), list = readMissed();
        if (state.activeId && list.some(m => m.id === state.activeId && m.reason === null)) return;
        const next = list.find(m => m.reason === null && !m.asked);
        if (!next) { if (state.activeId) { delete state.activeId; writeJson(chatStateKey, state); } refreshChat(); return; }
        next.asked = true; writeJson(missedKey, list);
        state.activeId = next.id; writeJson(chatStateKey, state);
        addChatMessage("bot", `Hey ${username}, “${next.text}” was unfinished ${dayWord(next.day)}. Can I know the reason, why didn't you finish it? 🙂`, { missedId: next.id });
        notifyBrowser("TO DO Daily", `“${next.text}” was unfinished ${dayWord(next.day)}. Tap to tell me why.`, `missed-${next.id}`);
        chatPopupDismissed = false;
    }
    let chatBusy = false, chatTyping = false, chatPopupDismissed = false;
    function activeMissed() {
        const state = readChatState();
        return readMissed().find(m => m.id === state.activeId && m.reason === null) || null;
    }
    function recordReason(active, text) {
        const list = readMissed(), entry = list.find(m => m.id === active.id);
        if (entry) { entry.reason = text; entry.answeredAt = Date.now(); entry.kind = classifyReason(text); writeJson(missedKey, list); }
        const state = readChatState(); if (state.activeId === active.id) delete state.activeId; writeJson(chatStateKey, state);
    }
    function chatContext(active) {
        const brief = list => list.slice(0, 40).map((t, i) => ({ n: i + 1, text: t.text.slice(0, 120), done: t.completed, todayOnly: !!t.oneDay }));
        const byDay = ids => Object.fromEntries(ids.map(d => [d, brief(readTaskArray(`${weekTasksKey}_${d}`)).map(({ text, done }) => ({ text, done }))]));
        const niceDay = key => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "short", year: "numeric" });
        const now = new Date();
        const dailyAll = readTaskArray(dailyStorageKey);
        const dailyOnly = dailyAll.filter(t => !t.oneDay);
        const planOnly = dailyAll.filter(t => t.oneDay);
        // Scores: how many tasks were finished on each recent day.
        const log = readDailyLog(), todayKey = dateKey(appNow());
        const scores = Object.keys(log).sort().slice(-21).map(key => {
            const entry = log[key], done = Math.max(entry.total, entry.completedTaskIds.length), planned = Math.max(entry.planned, done);
            return { date: key, day: niceDay(key), done, planned, percent: planned ? Math.round(done / planned * 100) : 0 };
        });
        const weekly = Object.values(readWeeklyData()).filter(w => w && w.weekStart).sort((a, b) => String(a.weekStart).localeCompare(String(b.weekStart))).slice(-5)
            .map(w => ({ weekStarting: niceDay(w.weekStart), completionPercent: Number(w.completionPercent) || 0, doneByDay: w.daily || {}, plannedByDay: w.plannedDaily || {} }));
        const upcoming = reminders.filter(r => r.timestamp > Date.now() - 24 * 3600 * 1000).sort((a, b) => a.timestamp - b.timestamp).slice(0, 25)
            .map(r => ({ title: String(r.title).slice(0, 100), when: new Date(r.timestamp).toLocaleString("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }), inDays: Math.round((r.timestamp - Date.now()) / 86400000), past: r.timestamp < Date.now() }));
        const missedHistory = readMissed().slice(-15).map(m => ({ task: m.text.slice(0, 100), day: m.day, reason: m.reason ? String(m.reason).slice(0, 150) : null }));
        const todayKeyNow = dateKey(appNow()), todayIdNow = dayIds[(appNow().getDay() + 6) % 7];
        const todayTasks = [
            ...dailyOnly.map(t => ({ text: t.text.slice(0, 100), done: !!t.completed, list: "Daily Progress" })),
            ...planOnly.map(t => ({ text: t.text.slice(0, 100), done: !!t.completed, list: "Today's plan" })),
            ...readTaskArray(`${weekTasksKey}_${todayIdNow}`).filter(t => !t.onDate || t.onDate === todayKeyNow).map(t => ({ text: t.text.slice(0, 100), done: !!t.completed, list: dayNames[todayIdNow] }))
        ].slice(0, 60);
        const yest = appNow(); yest.setDate(yest.getDate() - 1);
        const recent = recentMatches();
        return {
            name: username,
            recentTasks: recent.alive.map(m => ({ text: m.text.slice(0, 100), where: m.label })),
            recentlyRemoved: recent.gone.slice(0, 3),
            todayTasks, yesterday: niceDay(dateKey(yest)),
            now: now.toLocaleString("en-US", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }),
            today: todayKey, todayName: niceDay(todayKey), dayStartsAt: "4 AM",
            todayStats: { dailyDone: dailyOnly.filter(t => t.completed).length, dailyTotal: dailyOnly.length, planDone: planOnly.filter(t => t.completed).length, planTotal: planOnly.length },
            daily: brief(dailyOnly),
            todayPlan: planOnly.slice(0, 40).map(t => ({ text: t.text.slice(0, 120), done: t.completed })),
            weekdays: byDay(dayIds.slice(0, 5)), weekend: byDay(dayIds.slice(5)),
            scores, weekly, reminders: upcoming, missedHistory,
            pendingCheckIn: active ? { task: active.text, when: dayWord(active.day), timesMissed: readMissed().filter(m => m.text.toLowerCase() === active.text.toLowerCase()).length } : null,
            lastDiscussedTask: (() => { const last = readMissed().filter(m => m.reason).sort((a, b) => (b.answeredAt || 0) - (a.answeredAt || 0))[0]; return last ? { task: last.text.slice(0, 100), reason: String(last.reason).slice(0, 120), timesMissed: readMissed().filter(m => m.text.toLowerCase() === last.text.toLowerCase()).length } : null; })()
        };
    }
    async function askAssistant(active) {
        const messages = readChat().filter(m => !m.isError).slice(-12).map(m => ({ role: m.role === "bot" ? "assistant" : "user", content: (m.replyTo ? `(replying to ${m.replyTo.role === "bot" ? "the assistant's message" : "their own message"}: "${String(m.replyTo.text).slice(0, 100)}") ` : "") + String(m.text).slice(0, 800) }));
        const body = JSON.stringify({ messages, context: chatContext(active) });
        for (let attempt = 0; attempt < 2; attempt++) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 28000);
            try {
                const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: controller.signal });
                if (response.status === 503) return { notConfigured: true };
                if (response.ok) {
                    const data = await response.json();
                    if (data && typeof data.reply === "string" && data.reply.trim()) return { reply: data.reply.trim(), actions: Array.isArray(data.actions) ? data.actions.slice(0, 5) : [], reasonGiven: data.reasonGiven === true, askList: typeof data.askList === "string" ? data.askList.trim().slice(0, 200) : "" };
                    return { failed: "empty" };
                }
                return { failed: response.status === 429 ? "rate" : "busy" };   // server already tried every provider: do not wait twice
            } catch (error) {
                if (error && error.name === "AbortError") return { failed: "timeout" };
                if (attempt === 0 && navigator.onLine !== false) { await new Promise(r => setTimeout(r, 500)); continue; }
                return { failed: "offline" };
            } finally { clearTimeout(timer); }
        }
        return { failed: "offline" };
    }
    // Task changes the assistant asks for. Each one is checked here before anything is saved.
    let lastMade = [];
    function applyChatActions(actions) {
        const before = createdRefs; createdRefs = [];
        let notes;
        try { notes = applyChatActionsCore(actions); }
        finally { lastMade = createdRefs; createdRefs = before.concat(lastMade); if (lastMade.length) rememberTasks(lastMade); }
        return notes;
    }
    function applyChatActionsCore(actions) {
        const notes = [];
        let changed = false;
        const clean = v => typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 200) : "";
        const place = (list, task, position) => {
            // Position counts only the tasks of the same kind (Daily Progress tasks, not today's plan).
            const same = list.map((t, i) => (!!t.oneDay === !!task.oneDay ? i : -1)).filter(i => i >= 0);
            let slot = same.length;
            if (position === "top") slot = 0;
            else if (Number.isInteger(Number(position)) && Number(position) > 0) slot = Math.min(Number(position) - 1, same.length);
            const index = slot < same.length ? same[slot] : (same.length ? same[same.length - 1] + 1 : list.length);
            list.splice(index, 0, task);
            return slot + 1;
        };
        // Returns the position (> 0) when added, -1 when the same task already exists, 0 when saving failed.
        const addTo = (key, extra, text, position) => {
            const list = readTaskArray(key);
            if (list.some(t => t.text.toLowerCase() === text.toLowerCase() && !!t.oneDay === !!extra.oneDay && (t.onDate || null) === (extra.onDate || null))) return -1;
            const task = { id: makeId(), text, completed: false, ...extra };
            const number = place(list, task, position);
            if (!writeJson(key, list)) return 0;
            createdRefs.push({ key, id: task.id });
            return number;
        };
        const completions = [];
        const WEEK_WORDS = ["this", "next", "tomorrow"];
        // Adds a task to the right place. A single weekday is a one-time task unless the user asked for repetition.
        const doAdd = (action, text) => {
            let days = Array.isArray(action.days) ? [...new Set(action.days.filter(d => dayIds.includes(d)))] : [];
            const list = action.list;
            if (list === "today") { const n = addTo(dailyStorageKey, { oneDay: true, day: dateKey(appNow()) }, text, action.position); if (n > 0) { changed = true; notes.push(`Added “${text}” to your plan for today.`); } else if (n === -1) notes.push(`“${text}” is already in your plan for today.`); return; }
            if (!days.length && list === "daily") {
                const n = addTo(dailyStorageKey, {}, text, action.position);
                if (n > 0) { changed = true; lastAdded = { list: "daily", text }; notes.push(`Added “${text}” to Daily Progress (every day) at position ${n}.`); }
                else if (n === -1) notes.push(`“${text}” is already in Daily Progress.`);
                return;
            }
            let weekly = action.recurrence === "weekly";
            if (!days.length && (list === "weekdays" || list === "weekend")) { days = list === "weekdays" ? dayIds.slice(0, 5) : dayIds.slice(5); weekly = true; }
            if (!days.length) return;
            const week = WEEK_WORDS.includes(action.week) ? action.week : null;
            const added = [], dups = [];
            days.forEach(d => {
                const onDate = weekly ? null : resolveOnDate(d, week);
                const n = addTo(`${weekTasksKey}_${d}`, onDate ? { onDate } : {}, text, action.position);
                if (n > 0) added.push({ d, onDate }); else if (n === -1) dups.push(d);
            });
            if (added.length) {
                changed = true; lastAdded = { list: days.every(d => dayIds.slice(5).includes(d)) ? "weekend" : "weekdays", text };
                if (weekly) notes.push(`Added “${text}” as a repeating task every ${added.map(x => dayNames[x.d]).join(" and ")}.`);
                else notes.push(`Added “${text}” for ${added.map(x => niceDate(x.onDate)).join(" and ")} (one time only, it will not repeat).`);
            }
            if (dups.length) notes.push(`“${text}” is already on your ${dups.map(d => dayNames[d]).join(" and ")} list.`);
        };
        const moveTask = (listName, textLower, position) => {
            const keys = listName === "weekdays" ? dayIds.slice(0, 5).map(d => `${weekTasksKey}_${d}`) : listName === "weekend" ? dayIds.slice(5).map(d => `${weekTasksKey}_${d}`) : [dailyStorageKey];
            let moved = 0, title = "";
            keys.forEach(key => {
                const list = readTaskArray(key);
                const at = list.findIndex(t => !t.oneDay && t.text.toLowerCase() === textLower) !== -1 ? list.findIndex(t => !t.oneDay && t.text.toLowerCase() === textLower) : list.findIndex(t => !t.oneDay && textLower && t.text.toLowerCase().includes(textLower));
                if (at === -1) return;
                const [task] = list.splice(at, 1); title = task.text;
                const n = place(list, task, position);
                if (writeJson(key, list)) { moved = n; }
            });
            return moved ? { n: moved, title } : null;
        };
        actions.forEach(rawAction => {
            let action = rawAction;
            if (!action || typeof action !== "object") return;
            const text = /^add_/.test(action.type) ? tidyTaskText(clean(action.text)) : clean(action.text);
            if (action.type === "add_task" && action.list === "today") action = { ...action, type: "add_today_task" };
            if (action.type === "add_today_task" && text) {
                const n = addTo(dailyStorageKey, { oneDay: true, day: dateKey(appNow()) }, text, action.position);
                if (n > 0) { changed = true; notes.push(`Added “${text}” to your plan for today.`); }
                else if (n === -1) notes.push(`“${text}” is already in your plan for today.`);
            } else if (action.type === "add_task" && text) {
                doAdd(action, text);
            } else if (action.type === "move_task" && text) {
                let result = null, used = action.list;
                for (const name of (action.list ? [action.list] : ["daily", "weekdays", "weekend"])) { result = moveTask(name, text.toLowerCase(), action.position); if (result) { used = name; break; } }
                if (result) { changed = true; lastAdded = { list: used, text: result.title }; notes.push(`Moved “${result.title}” to position ${result.n}.`); }
                else notes.push(`I couldn't find “${text}” to move.`);
            } else if (action.type === "reschedule_task" && text) {
                const found = findTasksByText(text);
                if (found.length !== 1) notes.push(found.length ? `I found ${found.length} tasks like “${text}”. Please tell me which one you mean.` : `I couldn't find “${text}”.`);
                else {
                    const before = notes.length, old = found[0];
                    const prior = createdRefs; createdRefs = [];
                    doAdd({ ...action, text: old.text }, old.text);
                    const fresh = createdRefs; createdRefs = prior.concat(fresh);
                    if (fresh.length) { removeMatch(old); changed = true; }
                    else if (notes.length === before) notes.push("I couldn't move that task.");
                }
            } else if (action.type === "complete_task") {
                completions.push({ text: text.toLowerCase(), number: Number(action.number) || 0 });
            }
        });
        if (changed) { storageKey = activeListKey(); loadTasks(); renderTasks(); }
        completions.forEach(item => {
            const daily = readTaskArray(dailyStorageKey);
            const found = item.number ? daily[item.number - 1] : daily.find(t => item.text && t.text.toLowerCase().includes(item.text));
            if (!found) { notes.push("I couldn't find that task in Daily Progress."); return; }
            if (found.completed) { notes.push(`“${found.text}” is already done.`); return; }
            if (selectedView !== "daily") { selectedView = "daily"; localStorage.setItem(selectedViewKey, "daily"); switchTaskList(); }
            toggleTask(found.id);
            notes.push(`Marked “${found.text}” as done.`);
        });
        return notes;
    }
    // Removing tasks: always asks first. Finds tasks by their words across every list.
    function findTasksByText(text, day) {
        const q = String(text || "").toLowerCase().trim();
        if (!q && !day) return [];
        const groups = [
            { group: "daily", label: "Daily Progress", keys: [dailyStorageKey], pick: t => !t.oneDay },
            { group: "today", label: "Today's plan", keys: [dailyStorageKey], pick: t => !!t.oneDay },
            { group: "weekdays", label: "Weekdays", keys: dayIds.slice(0, 5).map(d => `${weekTasksKey}_${d}`), pick: () => true },
            { group: "weekend", label: "Weekend", keys: dayIds.slice(5).map(d => `${weekTasksKey}_${d}`), pick: () => true }
        ].filter(g => !day || g.keys.every(k => k !== dailyStorageKey)).map(g => day ? { ...g, keys: g.keys.filter(k => k.endsWith("_" + day)) } : g).filter(g => g.keys.length);
        const collect = test => {
            const found = [];
            groups.forEach(g => {
                const byText = new Map();
                g.keys.forEach(key => readTaskArray(key).forEach(t => {
                    if (!g.pick(t) || !test(t.text.toLowerCase())) return;
                    if (day) { /* only this weekday */ }
                    const id = t.text.toLowerCase() + (t.onDate || "");
                    if (!byText.has(id)) byText.set(id, { text: t.text, label: (day ? dayNames[day] : g.label) + (t.onDate ? " (one time, " + niceDate(t.onDate) + ")" : ""), refs: [] });
                    byText.get(id).refs.push({ key, id: t.id });
                }));
                byText.forEach(v => found.push(v));
            });
            return found;
        };
        if (!q) return collect(() => true);
        const exact = collect(t => t === q);
        return exact.length ? exact : collect(t => t.includes(q));
    }
    function removeMatch(match) {
        let removed = 0;
        match.refs.forEach(ref => {
            const list = readTaskArray(ref.key), task = list.find(t => t.id === ref.id);
            if (!task) return;
            if (task.completed && ref.key === dailyStorageKey) { try { recordDailyCompletion(task, false); } catch {} }
            if (writeJson(ref.key, list.filter(t => t.id !== ref.id))) removed++;
        });
        if (removed) { storageKey = activeListKey(); loadTasks(); renderTasks(); }
        return removed > 0;
    }
    function askConfirmRemove(taskText, day) {
        const matches = findTasksByText(taskText, day);
        if (!matches.length) { addChatMessage("bot", `I couldn't find ${taskText ? `a task like “${taskText}”` : `a task on ${dayNames[day] || "that day"}`}. 🤔 Tell me a few words from it and I'll look again.`); return; }
        const list = readChat();
        const choices = matches.length === 1
            ? [{ label: "Yes, remove it", list: "yes" }, { label: "No, keep it", list: "no" }]
            : [...matches.slice(0, 4).map((m, i) => ({ label: `${m.text.slice(0, 28)} (${m.label})`, list: "pick" + i })), { label: "Cancel", list: "no" }];
        const lead = matches.length === 1 ? `Remove “${matches[0].text}” from ${matches[0].label}? This can't be undone.` : `I found ${matches.length} tasks like that. Which one should I remove?`;
        const msgId = makeId();
        list.push({ id: msgId, role: "bot", text: lead, ts: Date.now(), choices, removeMatches: matches.slice(0, 4) });
        writeJson(chatKey, list.slice(-200));
        setDst({ intent: "choose", kind: "remove", msgId, tries: 0 });
        refreshChat();
    }
    function chooseRemove(message, choice) {
        setDst(null);
        updateChatMessage(message.id, { chosen: choice.list });
        if (choice.list === "no") { addChatMessage("bot", "Okay, I kept it. 😊"); return; }
        const match = message.removeMatches[choice.list === "yes" ? 0 : Number(choice.list.slice(4))];
        if (!match) { addChatMessage("bot", "I couldn't find that task any more."); return; }
        addChatMessage("bot", removeMatch(match) ? `Done! 🗑️ Removed “${match.text}” from ${match.label}.` : "I couldn't remove that. Please try again.");
    }
    // "remove gym", "delete the water task from daily progress"
    function parseRemoveCommand(text) {
        const m = text.trim().match(/^(?:please\s+)?(?:remove|delete|erase|clear)\s+(?:the\s+|my\s+|this\s+|that\s+)*(?:task\s*)?[:\-,]?\s*(.+?)(?:\s+tasks?)?(?:\s+(?:from|in|off)\s+(?:the\s+|my\s+)?(?:daily progress|today'?s plan|plan for today|daily task|daily|week ?days?|weekend)(?:\s+list)?)?\s*[.!]*$/i);
        if (!m) return null;
        let body = m[1].trim(), day = null;
        const dayOnly = body.match(new RegExp("^(" + DAY_RE + ")$", "i"));
        if (dayOnly) return { text: "", day: dayIdFromWord(dayOnly[1]) };
        const tail = body.match(new RegExp("^(.*?)\\s+(?:on|from|for|of)\\s+(" + DAY_RE + ")(?:'?s)?(?:\\s+list)?$", "i"));
        if (tail) { body = tail[1].trim(); day = dayIdFromWord(tail[2]); }
        return body.length <= 200 && !/^(all|everything|chat|history|messages?)\b/i.test(body) ? { text: body, day } : null;
    }
    // Built-in answers used when the AI service is not connected, so the bot never goes silent.
    function localBrain(text) {
        if (/[\u0B80-\u0BFF]/.test(text)) return "";
        const t = text.toLowerCase().replace(/[^a-z0-9\s']/g, " ").replace(/\s+/g, " ").trim();
        const has = re => re.test(t);
        if (has(/\b(your name|who are you|what are you|ur name)\b/)) return "I'm your To Do Daily chat bot. You can ask me any question! 😊";
        if (has(/^(hi|hii+|hello|hey|hai|good (morning|afternoon|evening))\b/)) return `Hi ${username}! 👋 So happy to see you. How can I help you today? What's your plan?`;
        if (has(/\bhow are you\b/)) return "I'm doing great, thanks for asking! 😊 How are you feeling today?";
        if (has(/\b(thanks|thank you|thx)\b/)) return "You're most welcome! 😊 I'm always here if you need me.";
        if (has(/\b(bye|goodbye|see you|good night)\b/)) return `Bye ${username}! Have a lovely time, and don't forget your tasks. 👋`;
        if (has(/\bwhat('s| is)? (the )?time\b/)) return `It's ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} right now.`;
        if (has(/\b(date|day) (is it|today)|today's date|what day\b/)) return `Today is ${new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`;
        if (has(/\b(what can you do|help)\b/)) return "I can add tasks to Daily Progress, Today's plan, Weekdays or Weekend (even at a position like first or 2nd), move them, cheer you on, and ask why a task was missed. Just tell me what you need! 😊";
        return "";
    }
    let pendingAdd = null;
    const LIST_WORDS = "daily progress|today'?s plan|plan for today|my plan for today|my plan|daily task|daily|week ?days?|weekend";
    function listFromWord(w) { w = String(w || "").toLowerCase(); return !w ? null : /plan|daily task/.test(w) ? "today" : w.startsWith("daily") ? "daily" : w.startsWith("weekend") ? "weekend" : "weekdays"; }
    // A message is only taken as the answer to "why didn't you finish?" if it is not a command or a question.
    function looksLikeReason(text) {
        const t = text.trim();
        return !(/\?\s*$/.test(t) || /^(?:please\s+)?(?:add|create|put|move|change|changes|shift|remove|delete|tick|complete|set|show|tell|what|who|when|where|how|which|why|can you|could you|will you|do you|are you|hi|hello|hey)\b/i.test(t));
    }
    // Contextual help, not a judgement: which kind of reason is it?
    function classifyReason(text) {
        const t = text.toLowerCase();
        if (/\b(hospital|emergency|accident|ambulance|surgery|admitted|icu|passed away|funeral|died|death)\b/.test(t)) return "emergency";
        if (/\b(mom|mother|dad|father|parents?|family|sister|brother|grand(?:ma|pa|mother|father)|relatives?|function|wedding|guests?)\b/.test(t)) return "family";
        if (/\b(sick|ill|fever|cold|headache|pain|doctor|unwell|not feeling well|injur\w*|health)\b/.test(t)) return "health";
        if (/\b(professor|college|exam|lab|assignment|project|office|boss|meeting|work|class|urgent|deadline|submission)\b/.test(t)) return "work";
        if (/\b(friends?|buddies|hanging|hang out|party|movie|outing|games?)\b/.test(t)) return "social";
        if (/\b(gone out|went out|go out|going out|out of town|outside|trip|tour|travel\w*|out with)\b/.test(t)) return "outing";
        if (/\b(forgot|forget|forgotten|lazy|laziness|didn'?t feel|no mood|bored|skipped|did not want|didn'?t want|procrastinat\w*|distracted|phone|scrolling)\b/.test(t)) return "procrastination";
        if (/\b(tired|exhausted|sleep|slept|rest|burn(?:ed|t)? ?out|relax\w*)\b/.test(t)) return "rest";
        if (/\b(busy|clash|conflict|no time|late|traffic|schedule)\b/.test(t)) return "conflict";
        return "unclear";
    }
    const ordinal = n => n + (["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || "th");
    // How many times (in the last three weeks) the same kind of reason was already given, and how often the user went out in total.
    function reasonHistory(kind, skipId) {
        const since = Date.now() - 21 * 86400000;
        const done = readMissed().filter(m => m.reason && m.id !== skipId && (m.answeredAt || 0) > since);
        return { same: done.filter(m => m.kind === kind).length, goingOut: done.filter(m => ["social", "outing", "family"].includes(m.kind)).length };
    }
    function reasonReply(active, text) {
        const kind = classifyReason(text), task = `\u201c${active.text}\u201d`;
        const { same, goingOut } = reasonHistory(kind, active.id);
        const nth = same + 1;
        const tooMuch = ["social", "outing", "family"].includes(kind) && (nth >= 3 || goingOut >= 3);
        const lines = {
            emergency: `I'm really sorry you had to deal with that. Please take care of yourself and your family first, ${task} can wait. \u2764\uFE0F`,
            health: `I'm sorry you weren't feeling well. Your health matters more than any task, so rest and get better first.${nth >= 3 ? " But this keeps happening, so please do get it checked by a doctor." : ""}`,
            family: tooMuch ? `Family time is important, but this is the ${ordinal(nth)} time it has come before ${task}, and your daily progress is suffering. You're going out too much, so cut it down a little and finish your tasks first.`
                : `Okay, time with family is important, that's fine. But try not to repeat this: finish ${task} before you go out next time.`,
            social: tooMuch ? `Honestly, ${username}, this is the ${ordinal(nth)} time you've gone out with friends instead of finishing your tasks. That's too much, it's hurting your daily progress. Cut it down and finish your tasks first, then enjoy your time with friends.`
                : `Okay, you were out with friends. That's fine once in a while, but please don't repeat it: it affects your daily routine a lot. Try to finish ${task} and your other tasks first.`,
            outing: tooMuch ? `You've gone out instead of finishing your tasks again, and that's too often now. Please cut the outings down and finish ${task} first.`
                : `Going out is okay, but please don't make it a habit. Plan ${task} before you leave next time so your daily routine doesn't suffer.`,
            procrastination: nth >= 2 ? `That's the ${ordinal(nth)} time the reason was "I didn't feel like it". Be honest with yourself, this is turning into a habit and it will hurt your streak. Start with just 5 minutes of ${task} today.`
                : `Thanks for being honest. Low motivation happens, but don't let it become a habit. Try just 5 minutes of ${task} to get going.`,
            rest: `Rest is important, but your tasks shouldn't slip because of tiredness every time. Try doing ${task} when you have more energy.${nth >= 3 ? " If you're this tired often, sort out your sleep first." : ""}`,
            work: `Understood, college or work can't always be avoided. Next time, try to fit ${task} into a free slot the same day so your progress doesn't break.`,
            conflict: `That's understandable. Let's find a more realistic time for ${task} so it doesn't clash again.`,
            unclear: `Thanks for telling me. Let's make sure ${task} fits into your day next time.`
        };
        return `Thanks for telling me, ${username}. ${lines[kind]}`;
    }
    // ---- Follow-ups: "remove it", "move that to Sunday" ----
    // The last task(s) the chat created or acted on are remembered per user (chatState.lastTasks) for a few hours.
    const RECENT_TTL = 6 * 3600 * 1000;
    const isTaskKey = k => typeof k === "string" && (k === dailyStorageKey || k.startsWith(weekTasksKey + "_"));
    function keyLabel(key, task) {
        if (key === dailyStorageKey) return task && task.oneDay ? "Today's plan" : "Daily Progress";
        const day = key.slice(key.lastIndexOf("_") + 1);
        return (dayNames[day] || "that day") + (task && task.onDate ? ` (one time, ${niceDate(task.onDate)})` : "");
    }
    function rememberTasks(refs) {
        const items = [];
        (refs || []).forEach(ref => { if (!isTaskKey(ref.key)) return; const t = readTaskArray(ref.key).find(x => x.id === ref.id); if (t) items.push({ key: ref.key, id: ref.id, text: t.text }); });
        if (!items.length) return;
        const state = readChatState(); state.lastTasks = { ts: Date.now(), items: items.slice(0, 12) };
        writeJson(chatStateKey, state);
    }
    function recentMatches() {
        const out = { alive: [], gone: [] };
        let items = [];
        const recent = readChatState().lastTasks;
        if (recent && Array.isArray(recent.items) && Date.now() - (recent.ts || 0) < RECENT_TTL) items = recent.items;
        else {
            const last = readChat().slice().reverse().find(m => m.role === "user" && Array.isArray(m.created) && m.created.length && Date.now() - (m.ts || 0) < RECENT_TTL);
            if (last) items = last.created.map(r => ({ key: r.key, id: r.id, text: "" }));
        }
        const groups = new Map();
        items.forEach(it => {
            const t = isTaskKey(it.key) ? readTaskArray(it.key).find(x => x.id === it.id) : null;
            if (!t) { const n = it.text || "that task"; if (!out.gone.includes(n)) out.gone.push(n); return; }
            const k = t.text.toLowerCase();
            if (!groups.has(k)) groups.set(k, { text: t.text, labels: [], refs: [] });
            const g = groups.get(k); g.refs.push({ key: it.key, id: it.id }); g.labels.push(keyLabel(it.key, t));
        });
        groups.forEach(g => out.alive.push({ text: g.text, refs: g.refs, label: g.labels.join(", ") }));
        return out;
    }
    const REF = "(?:it|that|this|that task|this task|the task|that one|this one|the last task|the last one|the same task)";
    function parseFollowUp(text) {
        const t = text.trim().replace(/[.!]+$/, "").replace(/^(?:please|pls|ok|okay|hey|then|now|and|also)[\s,]+/i, "").replace(/\s+(?:please|pls|now)$/i, "").trim();
        const R = s => new RegExp(s, "i");
        let m;
        if (R(`^(?:remove|delete|erase|cancel|drop|get rid of|take off|clear)\\s+${REF}(?:\\s+task)?$`).test(t)) return { op: "remove" };
        if (R(`^(?:mark\\s+${REF}\\s+(?:as\\s+)?(?:done|completed?|finished)|(?:complete|finish|tick|check)\\s+${REF}|${REF}\\s+is\\s+(?:done|completed|finished))$`).test(t)) return { op: "complete" };
        if (R(`^(?:show|open|find|where is|what is|tell me about)\\s+(?:me\\s+)?${REF}$`).test(t)) return { op: "show" };
        if (R(`^make\\s+${REF}\\s+(?:a\\s+)?(?:daily|every\\s?day|everyday)(?:\\s+task)?$`).test(t)) return { op: "daily" };
        m = t.match(R(`^make\\s+${REF}\\s+(?:for\\s+|on\\s+)?(.+)$`));
        if (m && m[1].length <= 40) { const parsed = parseSchedule("task on " + m[1]); if (parsed && parsed.text === "task") return { op: "move", sched: parsed.sched }; }
        // "and Saturday too", "also on Sunday", "same for Monday": copy the last task to more days
        m = text.trim().replace(/[.!]+$/, "").match(/^(?:and|also|same(?:\s+task)?)\s+(?:(?:for|on)\s+)?(.+?)(?:\s+(?:too|as well|also))?$/i) || text.trim().replace(/[.!]+$/, "").match(/^(.+?)\s+(?:too|as well)$/i);
        if (m && m[1].length <= 40) { const parsed = parseSchedule("task on " + m[1]); if (parsed && parsed.text === "task") return { op: "copy", sched: parsed.sched }; }
        m = t.match(R(`^(?:rename|call)\\s+${REF}\\s+(?:to|as)\\s+(.+)$`)) || t.match(R(`^(?:change|set|update)\\s+(?:its|the)\\s+(?:name|title|text)\\s+to\\s+(.+)$`)) || t.match(R(`^change\\s+${REF}\\s+name\\s+to\\s+(.+)$`));
        if (m) return { op: "rename", text: m[1].trim().slice(0, 200) };
        if (R(`^(?:change|set|update|edit)\\s+(?:its|the|that|this)\\s+time\\b`).test(t)) return { op: "time" };
        m = t.match(R(`^(?:move|put|set)\\s+${REF}\\s+(?:to\\s+)?(?:the\\s+)?${POS_TOKEN}(?:\\s+(?:position|place|spot))?$`));
        if (m) { const position = positionFrom(m[1]); if (position !== null) return { op: "position", position }; }
        m = t.match(R(`^(?:change|move|shift|reschedule|postpone|push|put|set)\\s+${REF}\\s+(?:to|for|on|till|until|into)\\s+(.+)$`));
        if (m) {
            const body = m[1].trim();
            if (/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\bo'?clock\b/i.test(body)) return { op: "time" };
            const parsed = parseSchedule("task on " + body);
            return { op: "move", sched: parsed ? parsed.sched : null };
        }
        return null;
    }
    function completeMatch(match) {
        let done = 0, already = 0;
        match.refs.forEach(ref => {
            const list = readTaskArray(ref.key), task = list.find(t => t.id === ref.id);
            if (!task) return;
            if (task.completed) { already++; return; }
            task.completed = true; task.completedAt = Date.now();
            if (Number.isFinite(Number(task.scheduledAt))) task.timeNotified = true;
            if (task.alarm) task.alarmCancelledDate = dateKey(new Date());
            if (writeJson(ref.key, list)) { done++; try { recordDailyCompletion(task, true); } catch {} }
        });
        if (done) { storageKey = activeListKey(); loadTasks(); renderTasks(); try { renderDailyProgress(); } catch {} }
        return { done, already };
    }
    function doFollowUp(fu, match) {
        const name = `“${match.text}”`, where = match.label;
        const say = t => addChatMessage("bot", t);
        if (fu.op === "remove") { say(removeMatch(match) ? `Done! 🗑️ I removed ${name} from ${where}.` : `I couldn't remove ${name}. Please try again.`); return; }
        if (fu.op === "show") {
            const first = readTaskArray(match.refs[0].key).find(t => t.id === match.refs[0].id);
            say(`Here it is: ${name} is on ${where}${first && first.completed ? " and it's already done ✅" : ", not done yet"}.`); rememberTasks(match.refs); return;
        }
        if (fu.op === "complete") {
            const r = completeMatch(match);
            say(r.done ? `Done! ✅ I marked ${name} as completed (${where}).` : r.already ? `${name} is already marked as completed.` : `I couldn't find ${name} any more.`); rememberTasks(match.refs); return;
        }
        if (fu.op === "rename") {
            const clean = String(fu.text || "").replace(/\s+/g, " ").trim();
            if (!clean) { say("What should the new name be?"); return; }
            let renamed = 0, dup = false;
            match.refs.forEach(ref => {
                const list = readTaskArray(ref.key), task = list.find(t => t.id === ref.id);
                if (!task) return;
                if (list.some(t => t.id !== task.id && t.text.toLowerCase() === clean.toLowerCase() && !!t.oneDay === !!task.oneDay && (t.onDate || null) === (task.onDate || null))) { dup = true; return; }
                task.text = clean; if (writeJson(ref.key, list)) renamed++;
            });
            if (renamed) { storageKey = activeListKey(); loadTasks(); renderTasks(); }
            say(renamed ? `Done! ✏️ I renamed ${name} to “${clean}”.` : dup ? `There is already a task called “${clean}” there, so I changed nothing.` : `I couldn't rename ${name}.`); rememberTasks(match.refs); return;
        }
        if (fu.op === "time") { say(`I can't change a task's time from chat yet. Tap the clock icon next to ${name} in your list to set or change it. 🕒`); return; }
        if (fu.op === "position") {
            const key = match.refs[0].key, day = key.slice(key.lastIndexOf("_") + 1);
            const list = key === dailyStorageKey ? "daily" : dayIds.indexOf(day) < 5 ? "weekdays" : "weekend";
            const notes = applyChatActions([{ type: "move_task", text: match.text, list, position: fu.position }]);
            say(notes.length ? notes.map(n => "✓ " + n).join("\n") : "I couldn't move that."); return;
        }
        if (fu.op === "daily") {
            if (match.refs.every(r => r.key === dailyStorageKey) && !readTaskArray(dailyStorageKey).find(t => t.id === match.refs[0].id)?.oneDay) { say(`${name} is already a daily task.`); return; }
            const notes = applyChatActions([{ type: "add_task", text: match.text, list: "daily" }]);
            if (lastMade.length) { removeMatch(match); say(`Done! 🎉 ${name} is now a daily task (every day) and I removed the old copy from ${where}.`); }
            else say(notes.join("\n") || "I couldn't change that."); return;
        }
        if (fu.op === "copy") {
            const notes = applyChatActions([{ type: "add_task", text: match.text, ...scheduleToAction(fu.sched) }]);
            say(notes.length ? `Done! 🎉 I added ${name} there as well.\n${notes.map(n => "✓ " + n).join("\n")}` : "I couldn't add that."); return;
        }
        if (fu.op === "move") {
            if (!fu.sched) { say(`Which day should I move ${name} to? For example: “move it to Sunday” or “move it to tomorrow”.`); return; }
            const notes = applyChatActions([{ type: "add_task", text: match.text, ...scheduleToAction(fu.sched) }]);
            if (lastMade.length) { removeMatch(match); say(`Done! 🎉 I moved ${name} from ${where}.\n${notes.map(n => "✓ " + n).join("\n")}`); }
            else say(notes.length ? `I didn't move it. ${notes.join(" ")}` : "I couldn't move that.");
        }
    }
    function runFollowUp(fu, active) {
        let { alive, gone } = recentMatches();
        if (!alive.length && !gone.length && active) alive = findTasksByText(active.text).map(m => ({ text: m.text, refs: m.refs, label: m.label }));
        if (!alive.length) {
            if (gone.length) addChatMessage("bot", fu.op === "remove" ? `“${gone[0]}” is already removed. ✅ Nothing else was changed.` : `I can't find “${gone[0]}” any more, it was probably removed already.`);
            else addChatMessage("bot", "I'm not sure which task you mean yet. 🤔 Tell me a few words from it, for example “remove gym” or “mark gym as done”.");
            return;
        }
        if (alive.length === 1) { doFollowUp(fu, alive[0]); return; }
        const list = readChat(), msgId = makeId();
        const picks = alive.slice(0, 4);
        list.push({ id: msgId, role: "bot", text: "You added more than one task a moment ago. Which one do you mean? (tap one, or say “first”, “second”…)", ts: Date.now(),
            choices: [...picks.map((m, i) => ({ label: `${m.text.slice(0, 28)} (${m.label.slice(0, 24)})`, list: "fu" + i })), { label: "Cancel", list: "no" }], followUp: { fu, matches: picks } });
        writeJson(chatKey, list.slice(-200));
        setDst({ intent: "choose", kind: "followUp", msgId, tries: 0 });
        refreshChat();
    }
    function chooseFollowUp(message, choice) {
        setDst(null);
        updateChatMessage(message.id, { chosen: choice.list });
        if (choice.list === "no") { addChatMessage("bot", "Okay, I left everything as it is. 😊"); return; }
        const match = message.followUp.matches[Number(choice.list.slice(2))];
        if (!match) { addChatMessage("bot", "I couldn't find that task any more."); return; }
        doFollowUp(message.followUp.fu, match);
    }
    // The AI could not answer: say so honestly and offer Retry. Nothing is guessed.
    function smallTalkOnly(text) { return localBrain(text); }
    function showAiFailure(text, result) {
        const quick = smallTalkOnly(text);
        if (quick) { addChatMessage("bot", quick); return; }
        const list = readChat();
        if (result && result.notConfigured) {
            list.push({ id: makeId(), role: "bot", text: "The AI service isn't connected on this site yet (the server key is missing), so I can't answer that one. I can still add, move, remove and complete tasks.", ts: Date.now(), isError: true });
        } else {
            const why = { timeout: "the AI took too long to answer", offline: "I couldn't connect (please check your internet)", rate: "too many requests were sent at once", busy: "the AI service is busy or unavailable right now" }[(result && result.failed)] || "the AI service didn't send an answer";
            list.push({ id: makeId(), role: "bot", text: `I couldn't get an answer just now: ${why}. I didn't want to guess, so nothing was made up. Tap Retry to ask again. 🙏`, ts: Date.now(), isError: true,
                choices: [{ label: "Retry", list: "retry" }], retry: { text, userId: currentUserMsgId } });
        }
        writeJson(chatKey, list.slice(-200));
        refreshChat();
    }
    function retryChat(message) {
        updateChatMessage(message.id, { chosen: "retry" });
        if (chatBusy || !message.retry) return;
        handleUserReply(message.retry.text, message.retry.userId);
    }
    async function handleUserReply(text, existingId, reply) {
        if (chatBusy) return;
        const id = existingId || addChatMessage("user", text, reply ? { replyTo: reply } : undefined);
        currentUserMsgId = id; createdRefs = [];
        const own = readChat().find(m => m.id === id);
        currentReply = own && own.replyTo ? own.replyTo : null;
        try { await processUserText(text); }
        finally {
            const mine = createdRefs.slice();
            if (mine.length) {
                const owner = readChat().find(m => m.id === id);
                updateChatMessage(id, { created: [...((owner && owner.created) || []), ...mine] });
                // An edited message replaces the task it created before (never a second copy).
                if (editReplace && editReplace.length) removeMatch({ refs: editReplace.filter(r => !mine.some(c => c.key === r.key && c.id === r.id)), text: "" });
            }
            editReplace = null;
            refreshChat();
            requestAnimationFrame(() => { if (chatUi) chatUi.log.scrollTop = chatUi.log.scrollHeight; });
        }
    }
    // Speech-to-text writes sound-alike words wrongly ("2"/"two"/"too" for "to", "4" for "for", "ad" for "add",
    // "Fri day" for "Friday"). Fix them from grammar context so quantities like "2 liters" stay untouched.
    function normalizeSpeech(input) {
        let t = String(input || "");
        const DAY = "(?:mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(?:day)?s?";
        const DEST = "(?:" + DAY + "|tomorrow|today|tonight|daily|weekdays?|week days?|weekend|everyday|every day|my\\s+(?:plan|list|day)|the\\s+(?:daily|week|weekend|plan|list|today))\\b";
        t = t.replace(/\b(?:to|2|two|too)\s+morrow\b/gi, "tomorrow").replace(/\b(?:to|2|two|too)\s+night\b/gi, "tonight").replace(/\b(?:to|2|two|too)\s+day\s*$/i, "today").replace(/\bweek\s+end(s?)\b/gi, "weekend$1");
        t = t.replace(/\bwed\s*nes\s*day\b/gi, "Wednesday").replace(/\bwens\s*day\b/gi, "Wednesday");
        t = t.replace(/\b(mon|tues?|wednes|thurs?|fri|satur|sun)\s+day\b/gi, "$1day");                 // "Fri day" -> "Friday"
        t = t.replace(/^\s*ad\s+(?=[a-z0-9])/i, "add ");
        t = t.replace(/^\s*(?:ad|at|had)\s+(?=(?:a\s+|the\s+|new\s+)?(?:task\b|\d|[a-z]+\s+(?:to|2|too|two)\b))/i, "add ");
        t = t.replace(new RegExp("\\b(?:2|two|too)\\s+(?=" + DEST + ")", "gi"), "to ");               // "... 2 Friday" -> "... to Friday"
        t = t.replace(new RegExp("\\b(?:4|four)\\s+(?=" + DAY + "\\b)", "gi"), "for ");              // "... 4 Friday" -> "... for Friday"
        t = t.replace(/([a-z])\s+(?:2|too)\s+(?=(?:the|my|a|an|me|him|her|them|us|do|be|go|get|see|buy|call|read|make|take|have|study|finish|complete|check|send|meet|visit|pay|book|clean|wash|cook)\b)/gi, "$1 to ");
        t = t.replace(/\b(want|need|wanna|have|going|like|how|able|try|trying|forgot|forget|remember|supposed|ready)\s+(?:2|too|two)\s+(?=[a-z])/gi, "$1 to ");   // "I want 2 add" -> "I want to add"
        t = t.replace(/\b(?:two'?s|to'?s|tews)\s*day\b/gi, "Tuesday");
        // Politeness / intention frames: "can you add ...", "I want to add ...", "please could you remove it" -> the command itself.
        const VERB = "(?:add|create|put|remove|delete|erase|drop|clear|cancel|move|shift|mark|complete|finish|tick|rename|change|show|open|schedule|reschedule|postpone|make|set)";
        for (let i = 0; i < 2; i++) t = t.replace(new RegExp("^(?:(?:hey|hi|hello|ok|okay|so|then|well|now|and|also)[\\s,]+)?(?:(?:can|could|would|will)\\s+you\\s+(?:please\\s+)?|please\\s+|pls\\s+|i\\s+(?:want|need|would like|wanna|'d like)\\s+(?:you\\s+)?to\\s+|i'?d\\s+like\\s+(?:you\\s+)?to\\s+|let'?s\\s+|lets\\s+|you\\s+(?:can|should|must|have to)\\s+|just\\s+)(?=" + VERB + "\\b)", "i"), "");
        return t.replace(/\s{2,}/g, " ").trim();
    }
    // ---- Dialog state tracking ----
    // The chat remembers what it is waiting for (a missing task name, a day or list, a yes/no, a choice between tasks)
    // so a typed or spoken answer is understood in that context. The state is saved with the chat and expires after 30 minutes.
    const DST_TTL = 30 * 60 * 1000;
    function getDst() { const d = readChatState().dst; return d && typeof d === "object" && Date.now() - (d.ts || 0) < DST_TTL ? d : null; }
    function setDst(d) { const st = readChatState(); if (d) st.dst = { ...d, ts: Date.now() }; else if (st.dst) delete st.dst; else return; writeJson(chatStateKey, st); }
    const ORDINALS = { first: 0, "1st": 0, one: 0, "1": 0, second: 1, "2nd": 1, two: 1, "2": 1, third: 2, "3rd": 2, three: 2, "3": 2, fourth: 3, "4th": 3, four: 3, "4": 3 };
    function whereFromAnswer(t) {
        const clean = t.replace(/[.!?]+$/, "").replace(/^(?:in|on|to|into|for|under|at|put it in|add it to|the)\s+/i, "").trim();
        const w = clean.match(new RegExp("^(?:the\\s+)?(" + LIST_WORDS + ")$", "i"));
        if (w) return { label: w[1], where: { list: listFromWord(w[1]) || "today" } };
        if (/^(?:today|tonight)$/i.test(clean)) return { label: "today", where: { list: "today" } };
        const sched = clean.length <= 60 ? parseSchedule("task on " + clean) : null;
        return sched && sched.text === "task" ? { label: clean, where: scheduleToAction(sched.sched) } : null;
    }
    function handleDialogText(text) {
        const d = getDst(); if (!d) return false;
        const t = text.trim();
        const say = m => addChatMessage("bot", m);
        if (/^(?:cancel|never mind|nevermind|forget it|stop|no need|leave it|skip)\b/i.test(t)) { setDst(null); pendingAdd = null; say("No problem, cancelled. 😊"); return true; }
        const isQuestion = /\?\s*$/.test(t);
        const newCommand = isQuestion || !!(parseFollowUp(t) || parseMoveCommand(t) || parseRemoveCommand(t)) || /^(?:add|create|put|remove|delete|move|mark|complete|show|rename|change|schedule|reschedule|set|make|what|how|why|when|who)\b/i.test(t);
        if (d.intent === "add_task" && d.awaiting === "text") {
            if (newCommand) { setDst(null); return false; }
            const parsed = parseAddCommand("add task " + t) || { text: t.slice(0, 200) };
            const task = tidyTaskText(parsed.text);
            if (!task) { say("What task should I add?"); return true; }
            if (parsed.list || parsed.sched || d.slots && d.slots.list) {
                setDst(null); pendingAdd = null;
                const notes = applyChatActions([{ type: "add_task", text: task, list: parsed.sched ? undefined : (parsed.list || d.slots.list), position: parsed.position, ...scheduleToAction(parsed.sched) }]);
                say(notes.length ? `Done! 🎉\n${notes.map(n => "✓ " + n).join("\n")}` : "I couldn't add that. Please try again.");
            } else { pendingAdd = null; askWhereToAdd(task, undefined, parsed.position); }
            return true;
        }
        const msg = d.msgId ? readChat().find(m => m.id === d.msgId) : null;
        if (!msg || msg.chosen) { setDst(null); return false; }
        if (d.intent === "add_task" && d.awaiting === "where") {
            const ans = whereFromAnswer(t);
            if (ans) { completeAdd(msg, ans.label, ans.where); return true; }
            if (newCommand) { setDst(null); return false; }
            if ((d.tries || 0) >= 1) { setDst(null); updateChatMessage(msg.id, { chosen: "no" }); say("Okay, I didn't add it. Say “add …” again whenever you like. 😊"); return true; }
            setDst({ ...d, tries: (d.tries || 0) + 1 });
            say("Sorry, I didn't get where. Tell me a day (like “Friday” or “tomorrow”) or a list (“daily progress”, “weekdays”, “weekend”, “today”).");
            return true;
        }
        if (d.intent === "choose") {
            const yes = /^(?:yes|yeah|yep|yup|ya|yea|ok|okay|sure|confirm|do it|go ahead|please do|correct|right|remove it|delete it)\b/i.test(t);
            const no = /^(?:no|nope|nah|nay|don'?t|do not|keep it|leave it|not now)\b/i.test(t);
            const ord = t.toLowerCase().replace(/[.!]+$/, "").replace(/^(?:the\s+)?/, "").replace(/\s+(?:one|task)$/, "");
            const idx = Object.prototype.hasOwnProperty.call(ORDINALS, ord) ? ORDINALS[ord] : -1;
            const many = (msg.removeMatches && msg.removeMatches.length > 1) || (msg.followUp && msg.followUp.matches.length > 1);
            const run = key => msg.followUp ? chooseFollowUp(msg, { list: key }) : chooseRemove(msg, { list: key });
            if (no) { run("no"); return true; }
            if (yes && !many) { run(msg.followUp ? "fu0" : "yes"); return true; }
            if (idx >= 0 && many) {
                const n = (msg.removeMatches || msg.followUp.matches).length;
                if (idx < n) { run(msg.followUp ? "fu" + idx : "pick" + idx); return true; }
            }
            if (newCommand) { setDst(null); return false; }
            if ((d.tries || 0) >= 1) { setDst(null); updateChatMessage(msg.id, { chosen: "no" }); say("Okay, I left everything as it is. 😊"); return true; }
            setDst({ ...d, tries: (d.tries || 0) + 1 });
            say(many ? "Please tap one of the options, or say “first” or “second”." : "Please say yes or no. 🙂");
            return true;
        }
        setDst(null);
        return false;
    }
    async function processUserText(text) {
        text = normalizeSpeech(text) || text;
        let active = activeMissed();
        const replied = currentReply ? readChat().find(m => m.id === currentReply.id) : null;
        if (replied && replied.role === "bot") {
            const target = replied.missedId ? readMissed().find(m => m.id === replied.missedId && m.reason === null) : null;
            active = target || null;   // a reply to some other message is not the answer to the check-in
        }
        if (await handleRescheduleText(text)) return;
        if (handleDialogText(text)) return;
        setDst(null);
        if (/^(?:cancel|never mind|nevermind|forget it|stop)\b/i.test(text.trim()) && pendingAdd) { pendingAdd = null; addChatMessage("bot", "No problem, cancelled. 😊"); return; }
        const follow = parseFollowUp(text);
        if (follow && !(active && follow.op === "remove" && /^cancel/i.test(text.trim()))) { pendingAdd = null; runFollowUp(follow, active); return; }
        const move = parseMoveCommand(text);
        if (move && move.position !== null) {
            pendingAdd = null;
            const notes = applyChatActions([{ type: "move_task", text: move.text, list: move.list, position: move.position }]);
            addChatMessage("bot", notes.length ? `Done! 🎉\n${notes.map(n => "✓ " + n).join("\n")}` : "I couldn't move that. Please try again.");
            return;
        }
        const removeCmd = parseRemoveCommand(text);
        if (removeCmd) { pendingAdd = null; askConfirmRemove(removeCmd.text, removeCmd.day); return; }
        // "add a task" with nothing else: ask what task
        const bare = text.trim().match(new RegExp("^(?:please\\s+)?(?:add|create)\\s+(?:a\\s+|new\\s+|the\\s+|one\\s+|this\\s+)*tasks?(?:\\s+(?:to|in|into|under|on)\\s+(?:the\\s+)?(" + LIST_WORDS + "))?\\s*[.!?]*$", "i"));
        if (bare) {
            pendingAdd = { list: listFromWord(bare[1]) };
            setDst({ intent: "add_task", awaiting: "text", slots: { list: pendingAdd.list } });
            addChatMessage("bot", pendingAdd.list ? `Sure! 😊 What task should I add to ${LIST_LABELS[pendingAdd.list] || "Today's plan"}?` : "Sure! 😊 What task should I add?");
            return;
        }
        let cmd = parseAddCommand(text);
        if (!cmd && pendingAdd && !/\?\s*$/.test(text.trim())) {
            const asTask = parseAddCommand(`add task ${text.trim()}`);
            if (asTask) cmd = { ...asTask, list: asTask.list || pendingAdd.list };
        }
        if (cmd) {
            pendingAdd = null;
            if (cmd.list || cmd.sched) {
                const notes = applyChatActions([{ type: "add_task", text: cmd.text, list: cmd.sched ? undefined : cmd.list, position: cmd.position, ...scheduleToAction(cmd.sched) }]);
                addChatMessage("bot", notes.length ? `Done! 🎉\n${notes.map(n => "✓ " + n).join("\n")}\nTip: you can say “first position” to move it up.` : "I couldn't add that. Please try again.");
            } else askWhereToAdd(cmd.text, undefined, cmd.position);
            return;
        }
        pendingAdd = null;
        // An answer to "why didn't you finish it?" is analysed on the phone itself, so the reply is instant.
        if (active && looksLikeReason(text)) {
            chatBusy = true; chatTyping = true; refreshChat();
            await new Promise(r => setTimeout(r, 450));
            chatBusy = false; chatTyping = false;
            recordReason(active, text);
            addChatMessage("bot", reasonReply(active, text));
            offerReschedule(active);
            return;
        }
        chatBusy = true; chatTyping = true; refreshChat();
        const result = await askAssistant(active);
        chatBusy = false; chatTyping = false;
        if (!result || result.failed || result.notConfigured) { showAiFailure(text, result); return; }
        const removals = result.actions.filter(a => a && a.type === "remove_task" && ((typeof a.text === "string" && a.text.trim()) || dayIds.includes((a.days || [])[0])));
        const notes = applyChatActions(result.actions.filter(a => !(a && a.type === "remove_task")));
        if (active && result.reasonGiven) recordReason(active, text);
        if (result.askList && !notes.length) askWhereToAdd(result.askList, result.reply);
        else addChatMessage("bot", notes.length ? `${result.reply}\n\n${notes.map(n => "✓ " + n).join("\n")}` : result.reply);
        if (removals.length) askConfirmRemove(String(removals[0].text || "").trim().slice(0, 200), dayIds.includes((removals[0].days || [])[0]) ? removals[0].days[0] : null);
        if (active && result.reasonGiven) askNextMissed();
    }
    function refreshChat() {
        if (!chatUi) return;
        const badge = chatUi.badge, count = unansweredCount();
        badge.textContent = count > 9 ? "9+" : String(count);
        badge.hidden = count === 0;
        chatUi.fab.classList.toggle("has-unread", count > 0);
        chatUi.fab.setAttribute("aria-label", count ? `Open chat assistant, ${count} waiting` : "Open chat assistant");
        const active = activeMissed();
        const showPopup = !!active && chatUi.panel.hidden && !chatPopupDismissed;
        chatUi.popup.hidden = !showPopup;
        if (showPopup) chatUi.popupText.textContent = `“${active.text}” was unfinished ${dayWord(active.day)}. Tap to tell me why.`;
        const log = chatUi.log, stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
        log.replaceChildren();
        readChat().forEach(message => {
            const bubble = document.createElement("div");
            bubble.className = `chat-msg chat-${message.role}`;
            if (message.role === "user" && editingId === message.id) {
                bubble.classList.add("chat-editing"); bubble.dataset.id = message.id;
                const area = document.createElement("textarea");
                area.value = editDraft; area.rows = 2; area.maxLength = 1000; area.setAttribute("aria-label", "Edit your message");
                const fit = () => { area.style.height = "auto"; area.style.height = Math.min(area.scrollHeight + 2, 120) + "px"; };
                area.addEventListener("input", () => { editDraft = area.value; fit(); });
                area.addEventListener("keydown", event => {
                    if (event.key === "Escape") { event.stopPropagation(); cancelEdit(); }
                    else if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); area.blur(); saveEdit(); }
                });
                const row = document.createElement("div"); row.className = "chat-edit-actions";
                const save = document.createElement("button"); save.type = "button"; save.className = "chat-edit-save"; save.textContent = "Save"; save.addEventListener("click", saveEdit);
                const cancelButton = document.createElement("button"); cancelButton.type = "button"; cancelButton.className = "chat-edit-cancel"; cancelButton.textContent = "Cancel"; cancelButton.addEventListener("click", cancelEdit);
                row.append(cancelButton, save); bubble.append(area, row); log.appendChild(bubble);
                if (editFocus) { editFocus = false; setTimeout(() => { fit(); area.focus({ preventScroll: true }); area.setSelectionRange(area.value.length, area.value.length); }, 0); }
                return;
            }
            if (message.replyTo) {
                const q = document.createElement("span"); q.className = "chat-quote";
                const who = document.createElement("b"); who.textContent = message.replyTo.role === "bot" ? "Daily Coach" : "You";
                const snip = document.createElement("span"); snip.textContent = String(message.replyTo.text || "").slice(0, 140);
                q.append(who, snip); bubble.appendChild(q);
            }
            bubble.appendChild(document.createTextNode(message.text));
            if (message.role === "user" || !message.choices || message.retry) bubble.dataset.id = message.id;
            if (message.edited) { const mark = document.createElement("small"); mark.className = "chat-edited"; mark.textContent = " (edited)"; bubble.appendChild(mark); }
            log.appendChild(bubble);
            if (message.choices) {
                const row = document.createElement("div");
                row.className = "chat-choices";
                message.choices.forEach(choice => {
                    const b = document.createElement("button");
                    b.type = "button"; b.className = "chat-choice"; b.textContent = choice.label;
                    if (message.chosen) { b.disabled = true; if (message.chosen === choice.list) b.classList.add("picked"); }
                    else b.addEventListener("click", () => message.retry ? retryChat(message) : message.followUp ? chooseFollowUp(message, choice) : message.removeMatches ? chooseRemove(message, choice) : message.reschedule ? chooseReschedule(message, choice) : chooseList(message, choice));
                    row.appendChild(b);
                });
                log.appendChild(row);
            }
        });
        if (chatTyping) {
            const typing = document.createElement("div");
            typing.className = "chat-msg chat-bot chat-typing";
            typing.setAttribute("aria-label", "Daily Coach is typing");
            typing.innerHTML = "<span></span><span></span><span></span>";
            log.appendChild(typing);
        }
        if (stick || !chatUi.panel.hidden) log.scrollTop = log.scrollHeight;
    }
    // Keeps the bottom sheet above the on-screen keyboard.
    function fitChatToViewport() {
        if (!chatUi) return;
        const panelEl = chatUi.panel, vv = window.visualViewport;
        panelEl.style.bottom = ""; panelEl.style.height = "";
        if (panelEl.hidden || !vv) return;
        const gap = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        if (gap > 0) {
            panelEl.style.bottom = gap + "px";
            panelEl.style.height = Math.round(panelEl.classList.contains("maximized") ? vv.height : Math.min(window.innerHeight * 0.7, vv.height)) + "px";
        }
    }
    function openChat() {
        if (!readChat().length) addChatMessage("bot", `Hi ${username}! How can I help you today? What's your plan?`);
        askNextMissed();
        chatUi.panel.hidden = false;
        chatUi.popup.hidden = true;
        chatUi.fab.classList.add("chat-open");
        chatUi.fab.setAttribute("aria-expanded", "true");
        fitChatToViewport();
        refreshChat(); autosizeChat();
        if (window.matchMedia("(pointer: fine)").matches) setTimeout(() => chatUi.input.focus({ preventScroll: true }), 50);
    }
    function closeChat() {
        if (!chatUi) return;
        chatUi.panel.hidden = true;
        fitChatToViewport();
        chatUi.fab.classList.remove("chat-open");
        chatUi.fab.setAttribute("aria-expanded", "false");
    }
    // Voice input: speech is turned into text in the chat box; the user presses Enter to send.
    // ---- Reply to a message (swipe right on a phone, or choose Reply in the menu) ----
    let replyTarget = null, currentReply = null;
    function paintReplyBar() {
        const bar = chatPanel.querySelector("#chatReplyBar"); if (!bar) return;
        bar.hidden = !replyTarget;
        if (replyTarget) { bar.querySelector("b").textContent = replyTarget.role === "bot" ? "Replying to Daily Coach" : "Replying to yourself"; bar.querySelector("span").textContent = replyTarget.text; }
        fitChatToViewport();
    }
    function startReply(id) {
        const message = readChat().find(m => m.id === id);
        if (!message) return;
        replyTarget = { id: message.id, role: message.role, text: String(message.text).replace(/\s+/g, " ").slice(0, 140) };
        paintReplyBar();
        chatUi.input.focus({ preventScroll: true });
    }
    function clearReply() { replyTarget = null; paintReplyBar(); }
    function setupSwipeReply() {
        const log = chatUi.log;
        let el = null, x0 = 0, y0 = 0, dx = 0, tracking = false, locked = false;
        const finish = () => {
            if (el) {
                const go = locked && dx >= 56;
                el.style.transition = "transform .2s"; el.style.transform = ""; el.classList.remove("swipe-ready");
                if (go) { try { if (navigator.vibrate) navigator.vibrate(15); } catch {} startReply(el.dataset.id); }
            }
            el = null; tracking = false; locked = false; dx = 0;
        };
        log.addEventListener("pointerdown", event => {
            if (event.pointerType === "mouse") return;   // on a computer use the right-click menu
            const bubble = event.target.closest && event.target.closest(".chat-msg[data-id]");
            if (!bubble || bubble.classList.contains("chat-editing")) return;
            el = bubble; x0 = event.clientX; y0 = event.clientY; dx = 0; tracking = true; locked = false;
        });
        log.addEventListener("pointermove", event => {
            if (!tracking) return;
            const mx = event.clientX - x0, my = event.clientY - y0;
            if (!locked) {
                if (Math.abs(my) > 12 && Math.abs(my) > Math.abs(mx)) { tracking = false; el = null; return; }
                if (mx > 10 && mx > Math.abs(my) * 1.5) { locked = true; try { log.setPointerCapture(event.pointerId); } catch {} }
                else return;
            }
            dx = Math.max(0, Math.min(mx, 80));
            el.style.transition = "none"; el.style.transform = `translateX(${dx}px)`; el.classList.toggle("swipe-ready", dx >= 56);
        });
        ["pointerup", "pointercancel"].forEach(name => log.addEventListener(name, finish));
        chatPanel.querySelector("#chatReplyCancel").addEventListener("click", clearReply);
    }
    // ---- Edit / delete your own messages (long-press on a phone, right-click or hold on a computer) ----
    let menuEl = null, menuOpenedAt = 0, editingId = null, editDraft = "", editFocus = false;
    function closeMessageMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
    function placeMenu(x, y) {
        const w = menuEl.offsetWidth, h = menuEl.offsetHeight;
        menuEl.style.left = Math.max(8, Math.min(x, window.innerWidth - w - 8)) + "px";
        menuEl.style.top = Math.max(8, Math.min(y, window.innerHeight - h - 8)) + "px";
    }
    function menuButton(label, fn, danger) {
        const b = document.createElement("button");
        b.type = "button"; b.setAttribute("role", "menuitem"); b.textContent = label;
        if (danger) b.classList.add("danger");
        b.addEventListener("click", fn);
        menuEl.appendChild(b);
        return b;
    }
    function openMessageMenu(id, x, y) {
        const message = readChat().find(m => m.id === id);
        if (!message) return;
        closeMessageMenu();
        menuEl = document.createElement("div");
        menuEl.className = "chat-menu"; menuEl.setAttribute("role", "menu"); menuEl.setAttribute("aria-label", "Message options");
        menuButton("Reply", () => { closeMessageMenu(); startReply(id); });
        if (message.role === "user") {
            menuButton("Edit message", () => { closeMessageMenu(); startEdit(id); });
            menuButton("Delete message", () => showDeleteConfirm(id, x, y), true);
        }
        document.body.appendChild(menuEl); menuOpenedAt = performance.now();
        placeMenu(x, y);
        menuEl.querySelector("button").focus({ preventScroll: true });
    }
    function showDeleteConfirm(id, x, y) {
        const message = readChat().find(m => m.id === id);
        if (!message || !menuEl) return;
        const alive = (message.created || []).filter(ref => readTaskArray(ref.key).some(t => t.id === ref.id));
        menuEl.replaceChildren();
        const q = document.createElement("div"); q.className = "chat-menu-title"; q.textContent = alive.length ? "Delete this message? The task it created stays unless you also choose to remove it." : "Delete this message?";
        menuEl.appendChild(q);
        menuButton(alive.length ? "Delete message only" : "Delete", () => { closeMessageMenu(); deleteMessage(id, false); }, true);
        if (alive.length) menuButton("Delete message and task", () => { closeMessageMenu(); deleteMessage(id, true); }, true);
        menuButton("Cancel", closeMessageMenu);
        placeMenu(x, y);
    }
    function deleteMessage(id, alsoTasks) {
        const message = readChat().find(m => m.id === id);
        if (!message) return;
        if (alsoTasks) {
            const refs = (message.created || []).filter(ref => readTaskArray(ref.key).some(t => t.id === ref.id));
            if (refs.length) removeMatch({ refs, text: "" });
        }
        writeJson(chatKey, readChat().filter(m => m.id !== id));
        if (editingId === id) editingId = null;
        refreshChat();
        showToast(alsoTasks ? "Message and task deleted." : "Message deleted.");
    }
    function startEdit(id) {
        const message = readChat().find(m => m.id === id);
        if (!message || chatBusy) return;
        editingId = id; editDraft = message.text; editFocus = true;
        refreshChat();
    }
    function cancelEdit() { editingId = null; refreshChat(); }
    function saveEdit() {
        const id = editingId, text = editDraft.trim().replace(/\s+/g, " ");
        const message = readChat().find(m => m.id === id);
        if (!message || chatBusy) return;
        if (!text) { showToast("A message can't be empty.", "!"); return; }
        if (text === message.text) { cancelEdit(); return; }
        editingId = null;
        editReplace = (message.created || []).filter(ref => readTaskArray(ref.key).some(t => t.id === ref.id));
        updateChatMessage(id, { text, edited: true, created: [] });
        refreshChat();
        handleUserReply(text, id);
    }
    function setupMessageMenu() {
        const log = chatUi.log;
        let timer = null, startX = 0, startY = 0, fired = false;
        const bubbleOf = target => target && target.closest ? target.closest(".chat-user[data-id]") : null;
        const anyBubble = target => target && target.closest ? target.closest(".chat-msg[data-id]") : null;
        const cancel = () => { clearTimeout(timer); timer = null; };
        log.addEventListener("pointerdown", event => {
            if (event.button > 0) return;
            const bubble = bubbleOf(event.target);
            if (!bubble || bubble.classList.contains("chat-editing")) return;
            fired = false; startX = event.clientX; startY = event.clientY; cancel();
            timer = setTimeout(() => { fired = true; timer = null; openMessageMenu(bubble.dataset.id, startX, startY); }, event.pointerType === "mouse" ? 600 : 450);
        });
        log.addEventListener("pointermove", event => { if (timer && Math.hypot(event.clientX - startX, event.clientY - startY) > 10) cancel(); });
        ["pointerup", "pointercancel", "pointerleave"].forEach(name => log.addEventListener(name, cancel));
        log.addEventListener("contextmenu", event => {
            const bubble = anyBubble(event.target);
            if (!bubble) return;
            event.preventDefault(); cancel();
            if (bubble.classList.contains("chat-editing")) return;
            if (!fired) openMessageMenu(bubble.dataset.id, event.clientX, event.clientY);
            fired = false;
        });
        log.addEventListener("scroll", () => { if (performance.now() - menuOpenedAt > 500) closeMessageMenu(); }, { passive: true });
        document.addEventListener("pointerdown", event => { if (menuEl && !menuEl.contains(event.target)) closeMessageMenu(); }, true);
        document.addEventListener("keydown", event => { if (event.key === "Escape" && menuEl) { closeMessageMenu(); event.stopPropagation(); } }, true);
    }
    let stopVoice = () => {};
    function autosizeChat() {
        const el = chatUi && chatUi.input; if (!el) return;
        el.style.height = "auto";
        el.style.height = Math.min(el.scrollHeight + 2, 128) + "px";
    }
    function setupVoice(mic, langButton) {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const langKey = `todoDaily_voiceLang_${email}`;
        let voiceLang = "en-IN", recognition = null;
        const paint = () => { langButton.textContent = voiceLang === "ta-IN" ? "தமிழ்" : "EN"; };
        paint();
        let micState = "unknown";   // from the Permissions API where the browser has it; speech recognition itself asks once, only after a tap
        try { if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "microphone" }).then(s => { micState = s.state; s.onchange = () => { micState = s.state; }; }).catch(() => {}); } catch {}
        const MIC_HELP = "The microphone is blocked for this site, so I can't hear you. \uD83C\uDFA4 To turn it on: on Android/Chrome tap the lock icon in the address bar \u2192 Permissions \u2192 Microphone \u2192 Allow. On iPhone open Settings \u2192 Apps \u2192 Safari \u2192 Microphone and choose Allow, then reload. I only use the microphone when you tap the mic button, and never the camera. You can type instead any time.";
        document.addEventListener("visibilitychange", () => { if (document.hidden) stopVoice(); });
        window.addEventListener("pagehide", () => stopVoice());
        let session = 0;
        stopVoice = () => { session++; if (recognition) { try { recognition.abort(); } catch {} recognition = null; } mic.classList.remove("listening"); mic.setAttribute("aria-pressed", "false"); };
        langButton.addEventListener("click", () => { voiceLang = voiceLang === "ta-IN" ? "en-IN" : "ta-IN"; try { localStorage.setItem(langKey, voiceLang); } catch {} paint(); if (recognition) recognition.stop(); });
        mic.addEventListener("click", () => {
            if (recognition) { try { recognition.stop(); } catch { try { recognition.abort(); } catch {} recognition = null; mic.classList.remove("listening"); } return; }
            if (!Recognition) { addChatMessage("bot", "Voice input isn't supported in this browser. You can use the microphone on your keyboard, or open the app in Chrome or Safari."); return; }
            if (micState === "denied") { addChatMessage("bot", MIC_HELP); return; }
            let failed = "";
            const mine = ++session;
            const base = chatUi.input.value.trim();
            const rec = new Recognition();
            rec.lang = voiceLang; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
            rec.onresult = event => { if (mine !== session) return; let heard = ""; for (let i = 0; i < event.results.length; i++) heard += event.results[i][0].transcript; chatUi.input.value = (base ? base + " " : "") + heard.trim(); autosizeChat(); chatUi.input.scrollTop = chatUi.input.scrollHeight; };
            rec.onerror = event => { failed = event.error || "error"; };
            rec.onnomatch = () => { failed = failed || "no-speech"; };
            rec.onend = () => {
                if (mine !== session) return;
                recognition = null; mic.classList.remove("listening"); mic.setAttribute("aria-pressed", "false");
                if (failed === "not-allowed" || failed === "service-not-allowed") { micState = "denied"; addChatMessage("bot", MIC_HELP); return; }
                const heard = chatUi.input.value.trim().replace(/\s+/g, " ");
                if (!heard) { if (failed && failed !== "aborted") showToast("I didn't catch that. Tap the mic and speak again.", "!"); return; }
                chatUi.input.value = heard; autosizeChat();
                if (window.matchMedia("(pointer: fine)").matches) chatUi.input.focus({ preventScroll: true });
            };
            try { recognition = rec; rec.start(); mic.classList.add("listening"); mic.setAttribute("aria-pressed", "true"); }
            catch { recognition = null; }
        });
    }
    function buildChatUI() {
        const fab = document.createElement("button");
        fab.type = "button"; fab.id = "chatFab"; fab.className = "chat-fab";
        fab.setAttribute("aria-label", "Open chat assistant"); fab.setAttribute("aria-expanded", "false"); fab.setAttribute("aria-controls", "chatPanel");
        fab.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.5-4.6A8 8 0 1 1 21 12Z"/><path d="M8.5 11.5h7M8.5 14.5h4.5"/></svg><span class="chat-badge" id="chatBadge" hidden>0</span>`;
        const chatPanel = document.createElement("section");
        chatPanel.id = "chatPanel"; chatPanel.className = "chat-panel"; chatPanel.hidden = true;
        chatPanel.setAttribute("role", "dialog"); chatPanel.setAttribute("aria-label", "Daily coach chat");
        chatPanel.innerHTML = `<header class="chat-header"><button type="button" class="icon-button chat-max" id="chatMax" aria-label="Maximize chat" aria-pressed="false"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button><div><strong>Daily Coach</strong><small>Checks in on tasks you miss</small></div><button type="button" class="icon-button chat-close" aria-label="Close chat">×</button></header><div class="chat-log" id="chatLog" aria-live="polite"></div><div class="chat-replybar" id="chatReplyBar" hidden><div><b></b><span></span></div><button type="button" id="chatReplyCancel" aria-label="Cancel reply">×</button></div><form class="chat-form" id="chatForm" novalidate><textarea id="chatInput" rows="1" maxlength="1000" placeholder="Type a message…" autocomplete="off" enterkeyhint="send" aria-label="Message Daily Coach"></textarea><button class="chat-mic" id="chatMic" type="button" aria-label="Speak your message"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button><button class="chat-send" type="submit" aria-label="Send">➤</button></form>`;
        const popup = document.createElement("div");
        popup.className = "chat-popup"; popup.hidden = true; popup.setAttribute("role", "status");
        popup.innerHTML = '<button type="button" class="chat-popup-open"><span class="chat-popup-text"></span></button><button type="button" class="chat-popup-close" aria-label="Dismiss">✕</button>';
        document.body.append(fab, popup, chatPanel);
        chatUi = { fab, popup, popupText: popup.querySelector(".chat-popup-text"), panel: chatPanel, badge: fab.querySelector(".chat-badge"), log: chatPanel.querySelector(".chat-log"), input: chatPanel.querySelector("#chatInput") };
        fab.addEventListener("click", () => chatUi.panel.hidden ? openChat() : closeChat());
        popup.querySelector(".chat-popup-open").addEventListener("click", () => openChat());
        popup.querySelector(".chat-popup-close").addEventListener("click", () => { chatPopupDismissed = true; popup.hidden = true; });
        const maxButton = chatPanel.querySelector("#chatMax");
        maxButton.addEventListener("click", () => {
            const on = chatPanel.classList.toggle("maximized");
            maxButton.setAttribute("aria-pressed", String(on)); maxButton.setAttribute("aria-label", on ? "Minimize chat" : "Maximize chat");
            maxButton.innerHTML = on ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>' : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
            fitChatToViewport();
        });
        document.addEventListener("keydown", event => { if (event.key === "Escape" && !chatPanel.hidden) closeChat(); });
        if (window.visualViewport) { window.visualViewport.addEventListener("resize", fitChatToViewport); window.visualViewport.addEventListener("scroll", fitChatToViewport); }
        setupVoice(chatPanel.querySelector("#chatMic"), document.createElement("button"));
        chatPanel.querySelector(".chat-close").addEventListener("click", closeChat);
        chatPanel.querySelector("#chatForm").addEventListener("submit", event => {
            event.preventDefault();
            const text = chatUi.input.value.trim().replace(/\s+/g, " ");
            if (!text || chatBusy) return;
            stopVoice();
            chatUi.input.value = ""; autosizeChat();
            chatUi.input.blur();   // closes the phone keyboard; tapping the box opens it again
            const reply = replyTarget; clearReply();
            handleUserReply(text, undefined, reply);
        });
        setupMessageMenu(); setupSwipeReply();
        chatUi.input.addEventListener("input", autosizeChat);
        chatUi.input.addEventListener("keydown", event => {
            // On a computer Enter sends and Shift+Enter makes a new line. On a phone Enter makes a new line.
            if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); chatPanel.querySelector("#chatForm").requestSubmit(); }
        });
        document.addEventListener("keydown", event => { if (event.key === "Escape" && !chatUi.panel.hidden) closeChat(); });
        refreshChat();
    }

    // Clock: one-line local date and 12-hour time, updated every second.
    function updateLiveClock() {
        const now = new Date();
        const date = now.toLocaleDateString(undefined, { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
        const time = now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
        $("clockLine").textContent = `${date}  |  ${time}`;
    }
    updateLiveClock(); setInterval(updateLiveClock, 1000);

    // Task Timer: optional local-time notification for a task.
    function fillTimeSelects(hourId, minuteId, defaultNextHour = false) {
        const hour = $(hourId), minute = $(minuteId); if (!hour || !minute) return;
        const base = new Date(); if (defaultNextHour) base.setHours(base.getHours() + 1, 0, 0, 0);
        let h = base.getHours() % 12; if (!h) h = 12;
        hour.value = String(h); minute.value = defaultNextHour ? "00" : String(base.getMinutes()).padStart(2, "0");
        if (defaultNextHour && $("taskAmPm")) $("taskAmPm").value = base.getHours() >= 12 ? "PM" : "AM";
    }
    // Typed time boxes: number keypad, auto-jump hour -> minute, always a valid value.
    function normalizeTimeInput(input) {
        const kind = input.dataset.time; let n = parseInt(String(input.value).replace(/\D/g, ""), 10);
        if (!Number.isFinite(n)) n = kind === "hour" ? 12 : 0;
        n = kind === "hour" ? Math.min(12, Math.max(1, n)) : Math.min(59, Math.max(0, n));
        input.value = kind === "hour" ? String(n) : String(n).padStart(2, "0");
    }
    document.addEventListener("focusin", event => { const el = event.target; if (el.classList && el.classList.contains("time-num") && !el.dataset.jumped) { try { el.select(); } catch {} setTimeout(() => { try { if (document.activeElement === el && !el.dataset.jumped) el.select(); } catch {} }, 0); } });
    ["click", "mouseup", "touchend"].forEach(type => document.addEventListener(type, event => { const el = event.target; if (el.classList && el.classList.contains("time-num")) setTimeout(() => { try { if (document.activeElement === el) el.select(); } catch {} }, 0); }));
    document.addEventListener("input", event => {
        const el = event.target; if (!el.classList || !el.classList.contains("time-num")) return;
        el.value = el.value.replace(/\D/g, "");
        if (el.value.length > 2) el.value = /^\d$/.test(event.data || "") ? event.data : el.value.slice(-1);
        // Typing over an old value ("7" then "7"): keep the digit just typed.
        if (el.value.length === 2 && Number(el.value) > (el.dataset.time === "hour" ? 12 : 59)) el.value = /^\d$/.test(event.data || "") ? event.data : el.value.slice(1);
        if (el.dataset.time === "hour" && el.value && (el.value.length === 2 || Number(el.value) > 1)) {
            const minute = el.closest("div, section, form")?.querySelector('.time-num[data-time="minute"]') || document.getElementById(el.id.replace("Hour", "Minute"));
            normalizeTimeInput(el); if (minute) { minute.dataset.jumped = "1"; minute.focus(); try { minute.select(); } catch {} setTimeout(() => { delete minute.dataset.jumped; }, 120); }
        }
    });
    document.addEventListener("focusout", event => { const el = event.target; if (el.classList && el.classList.contains("time-num")) normalizeTimeInput(el); });
    fillTimeSelects("taskHour","taskMinute",true);
    $("taskTimeToggle").addEventListener("click", () => { const show=$("taskTimeOptions").hidden; $("taskTimeOptions").hidden=!show; $("taskTimeToggle").setAttribute("aria-expanded",String(show)); });
    function selectedTimeParts(hourId, minuteId, ampmId) { normalizeTimeInput($(hourId)); normalizeTimeInput($(minuteId)); let h=Number($(hourId).value)%12; if($(ampmId).value==="PM")h+=12; return {hours:h,minutes:Number($(minuteId).value)}; }
    function timeLabel(date) { return date.toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit",hour12:true}); }
    function getTaskSchedule() {
        const parts=selectedTimeParts("taskHour","taskMinute","taskAmPm"); const now=new Date();
        let scheduled=new Date(now.getFullYear(),now.getMonth(),now.getDate(),parts.hours,parts.minutes,0,0);
        let tomorrow=false, dayName="";
        if(selectedView!=="daily"){
            // A time set on a weekday/weekend list means the next time THAT weekday comes round (e.g. Saturday 6:00 PM).
            const target=dayIds.indexOf(selectedDay), nowIdx=(now.getDay()+6)%7;
            let add=(target-nowIdx+7)%7; if(add===0&&scheduled.getTime()<=now.getTime()) add=7;
            scheduled.setDate(scheduled.getDate()+add);
            dayName=scheduled.toLocaleDateString(undefined,{weekday:"long"}); tomorrow=add===1;
        } else { tomorrow=scheduled.getTime()<=now.getTime(); if(tomorrow)scheduled.setDate(scheduled.getDate()+1); }
        return {scheduledAt:scheduled.getTime(), tomorrow, dayName, label:timeLabel(scheduled)};
    }

    // ---- Background notifications (Web Push): the server sends them at the exact time, even if the app is closed. ----
    const PUSH_SYNC_KEY = `todoDaily_pushSynced_${email}`;
    function b64urlToBytes(b64) { const pad = "=".repeat((4 - b64.length % 4) % 4); const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, c => c.charCodeAt(0)); }
    function ymdKey(d) { return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,"0")}${String(d.getDate()).padStart(2,"0")}`; }
    function computePushEvents() {
        const now = Date.now(), events = [], today = new Date(), todayDateKey = dateKey(today);
        try { reminders.forEach(r => { const at = Number(r.timestamp); if (r.notified || r.missedNotified || !Number.isFinite(at) || at < now - 60000) return; events.push({ id: `r:${r.id}`, at, title: `Reminder: ${r.title}`, body: "It's time for your reminder.", tag: `reminder-${r.id}` }); }); } catch {}
        const lists = [{ key: dailyStorageKey, day: null }, ...dayIds.map(d => ({ key: `${weekTasksKey}_${d}`, day: d }))];
        for (const { key, day } of lists) {
            for (const task of readTaskArray(key)) {
                const sched = Number(task.scheduledAt);
                if (!task.completed && Number.isFinite(sched)) {
                    const due = Number(task.snoozeUntil) || sched;
                    if (due >= now - 60000 && (!task.timeNotified || task.snoozeUntil)) events.push({ id: `t:${task.id}:${due}`, at: due, title: "TO DO Daily", body: `Time to start: ${task.text}, ${username}!`, tag: `task-${task.id}` });
                }
                const a = task.alarm;
                if (a && Number.isFinite(Number(a.hour)) && Number.isFinite(Number(a.minute))) {
                    const repeat = !!a.repeatDaily;
                    const span = day ? 8 : 14; let count = 0;
                    for (let i = 0; i < span * (day ? 7 : 1) && count < span; i++) {
                        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, Number(a.hour), Number(a.minute), 0, 0);
                        if (day && dayIds[(d.getDay() + 6) % 7] !== day) continue;
                        const isToday = i === 0;
                        if (d.getTime() < now - 60000) continue;
                        if (isToday && (task.completed || task.alarmCancelledDate === todayDateKey || a.lastFiredDate === todayDateKey || task.alarmStoppedDate === todayDateKey)) { if (!repeat) break; continue; }
                        events.push({ id: `a:${task.id}:${ymdKey(d)}`, at: d.getTime(), title: "TO DO Daily", body: `Alarm: ${task.text}`, tag: `alarm-${task.id}` });
                        count++; if (!repeat) break;
                    }
                }
            }
        }
        events.sort((x, y) => x.at - y.at);
        return events.slice(0, 300);
    }
    async function ensurePushSubscription() {
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || Notification.permission !== "granted") return null;
        const reg = await navigator.serviceWorker.ready;
        const keyRes = await fetch("/api/push-key", { cache: "no-store" });
        if (!keyRes.ok) return null;
        const { key } = await keyRes.json();
        if (!key) return null;
        let sub = await reg.pushManager.getSubscription();
        if (sub) {
            const cur = sub.options && sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
            const want = b64urlToBytes(key);
            if (cur && (cur.length !== want.length || cur.some((v, i) => v !== want[i]))) { await sub.unsubscribe().catch(() => {}); sub = null; }
        }
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(key) });
        return sub;
    }
    let pushSyncTimer = null, pushSyncing = false, pushSyncAgain = false;
    async function syncPushNow() {
        if (pushSyncing) { pushSyncAgain = true; return; }
        pushSyncing = true;
        try {
            const sub = await ensurePushSubscription();
            if (!sub) return;
            const events = computePushEvents();
            const res = await fetch("/api/push-sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), events }) });
            if (res.ok) { try { localStorage.setItem(PUSH_SYNC_KEY, String(Date.now())); } catch {} }
        } catch {} finally { pushSyncing = false; if (pushSyncAgain) { pushSyncAgain = false; schedulePushSync(); } }
    }
    function schedulePushSync(delay = 2000) { clearTimeout(pushSyncTimer); pushSyncTimer = setTimeout(syncPushNow, delay); }
    window.todoDailySyncPush = schedulePushSync;
    (function watchStorageForPush() {
        const em = email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const watched = new RegExp(`^todoDaily_(tasks_${em}|weekTasks_${em}_[a-z]{3}|reminders_${em})$`);
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { const r = original.call(this, k, v); try { if (this === localStorage && watched.test(String(k))) schedulePushSync(); } catch {} return r; };
    })();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") schedulePushSync(500); });
    setTimeout(schedulePushSync, 1500);
    // Permission can be granted later through the banner; pick that up and subscribe.
    let lastPushPermission = ("Notification" in window) ? Notification.permission : "denied";
    setInterval(() => { if (!("Notification" in window)) return; if (Notification.permission !== lastPushPermission) { lastPushPermission = Notification.permission; if (lastPushPermission === "granted") schedulePushSync(300); } }, 3000);
    function themedNotificationIcon() {
        try {
            const accent = (getComputedStyle(document.documentElement).getPropertyValue("--accent") || "#e50914").trim() || "#e50914";
            const c = document.createElement("canvas"); c.width = c.height = 192;
            const g = c.getContext("2d");
            g.fillStyle = accent; g.beginPath(); g.roundRect ? g.roundRect(0, 0, 192, 192, 44) : g.rect(0, 0, 192, 192); g.fill();
            g.strokeStyle = "#fff"; g.lineWidth = 18; g.lineCap = "round"; g.lineJoin = "round";
            g.beginPath(); g.moveTo(52, 100); g.lineTo(84, 132); g.lineTo(142, 64); g.stroke();
            return c.toDataURL("image/png");
        } catch { return "icons/icon-192.png"; }
    }
    function notifyBrowser(title, body, tag) {
        if (!("Notification" in window) || Notification.permission !== "granted") return;
        const icon = themedNotificationIcon();
        const options = { body, icon, badge: icon, tag: tag || "todo-daily", renotify: true, silent: false, vibrate: [300, 150, 300, 150, 600], data: { url: "todo.html" } };
        const fallback = () => { try { new Notification(title, options); } catch {} };
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
            navigator.serviceWorker.getRegistration().then(reg => { if (reg && reg.showNotification) reg.showNotification(title, options).catch(fallback); else fallback(); }).catch(fallback);
        } else fallback();
    }
    function alertBeep() {
        try { if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]); } catch {}
        try { const Ctx=window.AudioContext||window.webkitAudioContext; if(!Ctx)return; const ctx=new Ctx(); const osc=ctx.createOscillator(); const gain=ctx.createGain(); osc.type="sine"; osc.frequency.value=880; gain.gain.value=.08; osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime+.24); osc.onended=()=>ctx.close(); } catch {}
    }
    function showTimedAlert(title, description, actions) {
        $("alertModalTitle").textContent=title; $("alertModalDescription").textContent=description; const root=$("alertModalActions"); root.replaceChildren();
        actions.forEach(item=>{const b=document.createElement("button");b.type="button";b.className=`btn ${item.primary?"btn-primary":"btn-outline"} modal-action`;b.textContent=item.label;b.addEventListener("click",()=>{ $("alertModal").hidden=true; item.action(); });root.appendChild(b);});
        $("alertModal").hidden=false; alertBeep(); requestAnimationFrame(()=>root.querySelector("button")?.focus());
    }
    function checkTaskTimers() {
        const now=Date.now();
        tasks.forEach(task=>{
            if(task.completed || !Number.isFinite(Number(task.scheduledAt))) return;
            const due=Number(task.snoozeUntil)||Number(task.scheduledAt);
            if(due>now || task.timeNotified && !task.snoozeUntil) return;
            task.timeNotified=true; delete task.snoozeUntil; saveTasks();
            notifyBrowser("TO DO Daily",`Time to start: ${task.text}, ${username}!`,`task-${task.id}`);
            showTimedAlert(`Time to start: ${task.text}, ${username}!`,"Your scheduled task is ready.",[
                {label:"Done",primary:true,action:()=>{const found=tasks.find(t=>t.id===task.id);if(found&&!found.completed)toggleTask(found.id);}},
                {label:"Snooze 5 min",action:()=>{const found=tasks.find(t=>t.id===task.id);if(found&&!found.completed){found.snoozeUntil=Date.now()+5*60*1000;saveTasks();showToast("Task snoozed for 5 minutes.","!");}}},
                {label:"Close",action:()=>{}}
            ]);
        });
    }
    // Task Alarm: per-task local-time alarms with repeating Web Audio and one-fire-per-day guards.
    let alarmAudioContext=null, alarmOscillators=[], alarmPulse=null, alarmSafetyTimer=null, activeAlarmTaskId=null;
    function formatAlarmTime(a){const h=((Number(a.hour)||0)%12)||12;return `${h}:${String(Number(a.minute)||0).padStart(2,'0')} ${Number(a.hour)>=12?'PM':'AM'}`;}
    function alarmParts(a){return {hour:Number(a.hour)||0,minute:Number(a.minute)||0};}
    function stopAlarmSound(){if(alarmPulse)clearInterval(alarmPulse);if(alarmSafetyTimer)clearTimeout(alarmSafetyTimer);alarmSafetyTimer=null;alarmPulse=null;alarmOscillators.forEach(o=>{try{o.stop();}catch{}});alarmOscillators=[];}
    function ringAlarmSound(){stopAlarmSound();try{const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;if(!alarmAudioContext)alarmAudioContext=new Ctx();const ctx=alarmAudioContext;ctx.resume?.().catch(()=>{});const beep=()=>{if(!alarmAudioContext)return;const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='sine';osc.frequency.value=880;gain.gain.value=.16;osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+.38);alarmOscillators.push(osc);};beep();alarmPulse=setInterval(beep,650);alarmSafetyTimer=setTimeout(()=>{if(activeAlarmTaskId)stopAlarmSound();},60000);}catch{}}
    function showAlarmModal(task, missed=false){activeAlarmTaskId=task.id;const overlay=$('taskAlarmModal');overlay.hidden=false;$('taskAlarmTitle').textContent=missed?`Missed alarm: ${task.text}`:`Time for: ${task.text}, ${username}!`;$('taskAlarmDescription').textContent=missed?'This alarm time passed while TO DO Daily was closed.':'Your task alarm is ringing.';ringAlarmSound();notifyBrowser('TO DO Daily alarm',`Time for: ${task.text}, ${username}!`);requestAnimationFrame(()=>$('taskAlarmStop').focus());}
    function closeAlarmModal(action){const task=tasks.find(t=>t.id===activeAlarmTaskId);stopAlarmSound();$('taskAlarmModal').hidden=true;activeAlarmTaskId=null;if(!task)return;if(action==='snooze'){task.alarmSnoozeUntil=Date.now()+5*60*1000;task.alarmSnoozeDate=dateKey(new Date());if(task.alarm)task.alarm.lastFiredDate=dateKey(new Date());}else if(action==='done'){if(!task.completed)toggleTask(task.id);}else if(action==='stop'){task.alarmStoppedDate=dateKey(new Date());}if(task.alarm&&!task.alarm.repeatDaily&&action!=='snooze')delete task.alarm;saveTasks();renderTasks();}
    function openAlarmEditor(taskId){const task=tasks.find(t=>t.id===taskId);if(!task)return;const modal=$('taskAlarmEditModal');modal.hidden=false;modal.dataset.taskId=taskId;const a=task.alarm;const sd=!a&&Number.isFinite(Number(task.scheduledAt))?new Date(Number(task.scheduledAt)):null;let h=a?Number(a.hour):(sd?sd.getHours():((new Date().getHours()+1)%24)),m=a?Number(a.minute):(sd?sd.getMinutes():0);const hour=((h%12)||12);$('alarmHour').value=String(hour);$('alarmMinute').value=String(m).padStart(2,'0');$('alarmAmPm').value=h>=12?'PM':'AM';$('alarmRepeatDaily').checked=sd?false:(a?a.repeatDaily!==false:true);requestAnimationFrame(()=>$('alarmHour').focus());}
    function initializeTaskAlarms(){let modal=$('taskAlarmEditModal');if(!modal){modal=document.createElement('div');modal.id='taskAlarmEditModal';modal.className='modal-overlay';modal.hidden=true;modal.innerHTML=`<section class="confirm-modal" role="dialog" aria-modal="true" aria-label="Set task alarm" tabindex="-1"><h2>Task alarm</h2><div class="alarm-fields"><label>Hour<input id="alarmHour" class="time-num" data-time="hour" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="Alarm hour"></label><label>Minute<input id="alarmMinute" class="time-num" data-time="minute" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-label="Alarm minute"></label><label>AM/PM<select id="alarmAmPm"><option>AM</option><option>PM</option></select></label></div><label class="alarm-repeat"><input id="alarmRepeatDaily" type="checkbox" checked> Repeat every day</label><div class="modal-actions"><button type="button" class="btn btn-primary" id="saveTaskAlarm">Save</button><button type="button" class="btn btn-outline" id="removeTaskAlarm">Remove alarm</button><button type="button" class="btn btn-outline" id="cancelTaskAlarm">Cancel</button></div></section>`;document.body.appendChild(modal);modal.addEventListener('click',e=>{if(e.target===modal)modal.hidden=true;});$('cancelTaskAlarm').addEventListener('click',()=>modal.hidden=true);$('saveTaskAlarm').addEventListener('click',()=>{try{const Ctx=window.AudioContext||window.webkitAudioContext;if(Ctx){if(!alarmAudioContext)alarmAudioContext=new Ctx();alarmAudioContext.resume?.().catch(()=>{});}}catch{}const task=tasks.find(t=>t.id===modal.dataset.taskId);if(!task)return;normalizeTimeInput($('alarmHour'));normalizeTimeInput($('alarmMinute'));let hour=Number($('alarmHour').value)%12;if($('alarmAmPm').value==='PM')hour+=12;if(!task.alarm&&Number.isFinite(Number(task.scheduledAt))&&!$('alarmRepeatDaily').checked){const when=new Date();when.setHours(hour,Number($('alarmMinute').value),0,0);if(when.getTime()<=Date.now())when.setDate(when.getDate()+1);task.scheduledAt=when.getTime();task.timeNotified=false;delete task.snoozeUntil;saveTasks();modal.hidden=true;renderTasks();return;}delete task.scheduledAt;delete task.timeNotified;task.alarm={hour,minute:Number($('alarmMinute').value),repeatDaily:$('alarmRepeatDaily').checked,lastFiredDate:'',missedDate:'',createdAt:Date.now()};delete task.alarmSnoozeUntil;delete task.alarmStoppedDate;saveTasks();modal.hidden=true;renderTasks();});$('removeTaskAlarm').addEventListener('click',()=>{const task=tasks.find(t=>t.id===modal.dataset.taskId);if(task){delete task.alarm;delete task.alarmSnoozeUntil;delete task.scheduledAt;delete task.timeNotified;delete task.snoozeUntil;saveTasks();renderTasks();}modal.hidden=true;});}}
    function activateListForAlarm(key){
        storageKey=key;
        if(key===dailyStorageKey){selectedView='daily';}
        else {const day=dayIds.find(d=>key===`${weekTasksKey}_${d}`);if(day){selectedDay=day;selectedView=['sat','sun'].includes(day)?'weekend':'weekdays';}}
        localStorage.setItem(selectedViewKey,selectedView);localStorage.setItem(selectedDayKey,selectedDay);
        tasks=readTaskArray(key);renderTaskViewSelectors();renderTasks();
    }
    // Task Alarm: check daily tasks and the task list for the current weekday/weekend day.
    function checkTaskAlarms(){
        const now=new Date(),today=dateKey(now),minuteOfDay=now.getHours()*60+now.getMinutes();if(activeAlarmTaskId)return;
        const keys=[dailyStorageKey,`${weekTasksKey}_${todayId}`];
        for(const key of keys){const list=readTaskArray(key);for(const task of list){const a=task.alarm;if(!a||!Number.isFinite(Number(a.hour))||!Number.isFinite(Number(a.minute)))continue;if(task.completed||task.alarmCancelledDate===today)continue;
            let shouldRing=false,missed=false;
            if(task.alarmSnoozeUntil&&task.alarmSnoozeDate===today&&Date.now()>=task.alarmSnoozeUntil){delete task.alarmSnoozeUntil;a.lastFiredDate=today;shouldRing=true;}
            const target=Number(a.hour)*60+Number(a.minute);
            if(!shouldRing&&a.lastFiredDate!==today&&task.alarmStoppedDate!==today&&minuteOfDay===target){a.lastFiredDate=today;shouldRing=true;}
            if(!shouldRing&&minuteOfDay>target&&a.missedDate!==today&&a.lastFiredDate!==today&&a.createdAt&&a.createdAt<new Date(now.getFullYear(),now.getMonth(),now.getDate(),Number(a.hour),Number(a.minute)).getTime()){a.missedDate=today;shouldRing=true;missed=true;}
            if(shouldRing){activateListForAlarm(key);const liveTask=tasks.find(t=>t.id===task.id);if(!liveTask)continue;saveTasks();notifyBrowser('TO DO Daily',`Alarm: ${liveTask.text}`,`alarm-${liveTask.id}`);showAlarmModal(liveTask,missed);return;}
        }}
    }
    function requestAlarmNotifications(){return;if(!('Notification'in window)||Notification.permission!=='default')return;const key=`todoDaily_alarmNotifPrompt_${email}`;if(localStorage.getItem(key))return;localStorage.setItem(key,'asked');openModal({title:'Allow alarm notifications?',description:'TO DO Daily can show a browser notification when a task alarm rings. You can still use alarms without notifications.',returnToPanel:false,buttons:[{label:'Allow notifications',primary:true,action:()=>{closeModal();Notification.requestPermission().catch(()=>{});}},{label:'Not now',action:()=>closeModal()}]});}
    $('taskAlarmModal')||(()=>{const el=document.createElement('div');el.id='taskAlarmModal';el.className='modal-overlay alarm-ringing-overlay';el.hidden=true;el.innerHTML=`<section class="confirm-modal alarm-ringing-modal" role="dialog" aria-modal="true" aria-labelledby="taskAlarmTitle" tabindex="-1"><div class="alarm-ring-icon">${ALARM_SVG}</div><h2 id="taskAlarmTitle">Time for your task!</h2><p id="taskAlarmDescription">Your task alarm is ringing.</p><div class="modal-actions"><button id="taskAlarmStop" type="button" class="btn btn-outline">Stop</button><button id="taskAlarmSnooze" type="button" class="btn btn-outline">Snooze 5 min</button><button id="taskAlarmDone" type="button" class="btn btn-primary">Mark as done</button></div></section>`;document.body.appendChild(el);$('taskAlarmStop').addEventListener('click',()=>closeAlarmModal('stop'));$('taskAlarmSnooze').addEventListener('click',()=>closeAlarmModal('snooze'));$('taskAlarmDone').addEventListener('click',()=>closeAlarmModal('done'));})();

    document.querySelectorAll("[data-filter]").forEach(button => button.addEventListener("click", () => {
        filter = button.dataset.filter;
        renderTasks();
    }));
    $("clearCompleted").addEventListener("click", () => {
        const previous = tasks;
        const removed = tasks.filter(task => task.completed);
        tasks = tasks.filter(task => !task.completed);
        if (!saveTasks()) { tasks = previous; return; }
        removed.forEach(task => recordDailyCompletion(task, false));
        renderTasks();
        showToast(`Completed tasks cleared, ${username}!`);
    });

    const dailyRolledAtLoad = rolloverDaily();
    storageKey = activeListKey();
    loadTasks();
    const resetHappened = dailyRolledAtLoad || (selectedView !== 'daily' && resetForNewDay(false));
    resetWeekdayTasksForToday();
    const testResetButton = $("testDailyReset");
    const undoResetButton = $("undoDailyReset");
    function resetSnapshotKeys() {
        return [...new Set([
            dailyStorageKey,
            ...dayIds.map(day => `${weekTasksKey}_${day}`),
            dailyLogKey,
            weeklyKey,
            lastResetKey,
            missedKey, chatKey, chatStateKey,
            ...dayIds.map(day => `${lastResetKey}_${day}`)
        ])];
    }
    function clearDailyResetUndoSnapshot() {
        clearTimeout(resetUndoTimer);
        resetUndoTimer = null;
        dailyResetUndoSnapshot = null;
        localStorage.removeItem(resetUndoSnapshotKey);
        if (undoResetButton) undoResetButton.hidden = true;
    }
    function expireDailyResetUndoSnapshot() {
        clearDailyResetUndoSnapshot();
        const actionButton = $("toastAction");
        if (actionButton) { actionButton.hidden = true; actionButton.onclick = null; }
    }
    function showUndoResetButton() {
        if (undoResetButton) undoResetButton.hidden = !dailyResetUndoSnapshot;
    }
    function restoreDailyResetSnapshot() {
        const snapshot = dailyResetUndoSnapshot;
        if (!snapshot || Date.now() > snapshot.expiresAt) {
            expireDailyResetUndoSnapshot();
            return;
        }
        clearTimeout(resetUndoTimer);
        Object.entries(snapshot.values).forEach(([key, value]) => {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
        });
        clearDailyResetUndoSnapshot();
        storageKey = activeListKey();
        loadTasks();
        renderTasks();
        renderDailyProgress();
        renderWeeklyProgress();
        showToast("Daily reset undone", "↶", 3000);
    }
    function beginDailyResetTest() {
        // Remove any previous undo window before taking a fresh, exact snapshot.
        clearDailyResetUndoSnapshot();
        const values = {};
        resetSnapshotKeys().forEach(key => { values[key] = localStorage.getItem(key); });
        dailyResetUndoSnapshot = { createdAt: Date.now(), expiresAt: Date.now() + 10000, values };
        localStorage.setItem(resetUndoSnapshotKey, JSON.stringify(dailyResetUndoSnapshot));
        showUndoResetButton();
        const yesterday = appNow();
        yesterday.setDate(yesterday.getDate() - 1);
        localStorage.setItem(lastResetKey, dateKey(yesterday));
        rolloverDaily(true);
        loadTasks();
        renderTasks();
        resetForNewDay(false);
        renderDailyProgress();
        showToast("Daily reset done", "✓", 10000, restoreDailyResetSnapshot);
        resetUndoTimer = setTimeout(expireDailyResetUndoSnapshot, 10000);
    }
    // Preserve the Undo window if the user refreshes within its ten-second lifetime.
    try {
        const savedSnapshot = JSON.parse(localStorage.getItem(resetUndoSnapshotKey) || "null");
        if (savedSnapshot && savedSnapshot.values && savedSnapshot.expiresAt > Date.now()) {
            dailyResetUndoSnapshot = savedSnapshot;
            showUndoResetButton();
            resetUndoTimer = setTimeout(expireDailyResetUndoSnapshot, savedSnapshot.expiresAt - Date.now());
        } else if (savedSnapshot) {
            localStorage.removeItem(resetUndoSnapshotKey);
        }
    } catch { localStorage.removeItem(resetUndoSnapshotKey); }
    testResetButton?.addEventListener("click", beginDailyResetTest);
    undoResetButton?.addEventListener("click", restoreDailyResetSnapshot);
    buildChatUI();
    renderTasks();
    if (resetHappened) showToast(`New day, ${username}! Your tasks are fresh again. Let's go! 💪`, "💪", 4500);
    repairPastPlanned();
    purgeExpiredOneTime();
    setInterval(() => { todayId = ['sun','mon','tue','wed','thu','fri','sat'][appNow().getDay()]; renderTaskViewSelectors(); const rolled = rolloverDaily(); if (rolled) { storageKey = activeListKey(); loadTasks(); renderTasks(); renderDailyProgress(); showToast(`New day, ${username}! Your tasks are fresh again. Let's go! 💪`, "💪", 4500); } resetWeekdayTasksForToday(); purgeExpiredOneTime(); }, 30000);
    setInterval(checkTaskTimers, 1000);
    // Notification permission banner (must be tapped by the user), birthday greeting, today's reminders.
    function setupNotifications() {
        const supported = "Notification" in window;
        const panelEl = document.querySelector(".task-panel");
        if (supported && Notification.permission === "default" && panelEl && !$("notifyBanner")) {
            const bar = document.createElement("div");
            bar.id = "notifyBanner"; bar.className = "notify-banner";
            bar.innerHTML = '<span class="notify-text">Turn on notifications so your phone or laptop alerts you when a task time, reminder or birthday arrives.</span><button type="button" class="btn btn-primary notify-allow">Allow</button><button type="button" class="notify-later" aria-label="Hide">✕</button>';
            panelEl.parentNode.insertBefore(bar, panelEl);
            bar.querySelector(".notify-later").addEventListener("click", () => bar.remove());
            bar.querySelector(".notify-allow").addEventListener("click", () => {
                const done = result => { bar.remove(); if (result === "granted") { showToast("Notifications are on.", "✓"); notifyBrowser("TO DO Daily", "Notifications are on. You will be alerted for task times, reminders and birthdays."); } };
                try { const r = Notification.requestPermission(done); if (r && r.then) r.then(done); } catch { bar.remove(); }
            });
        }
        // Birthday greeting (once per year)
        try {
            const accounts = JSON.parse(localStorage.getItem("todoDaily_accounts") || "{}");
            const dob = String((accounts[email] || {}).dob || "");
            const m = dob.match(/^(\d{4})-(\d{2})-(\d{2})$/), now = new Date();
            if (m && Number(m[2]) === now.getMonth() + 1 && Number(m[3]) === now.getDate()) {
                const key = `todoDaily_birthdayGreeted_${email}`;
                if (localStorage.getItem(key) !== String(now.getFullYear())) {
                    localStorage.setItem(key, String(now.getFullYear()));
                    const text = `Happy Birthday, ${username}! 🎂 Wishing you a wonderful year ahead. — From To Do Daily`;
                    notifyBrowser("Happy Birthday from To Do Daily 🎂", `Happy Birthday, ${username}! Have a wonderful day.`, "birthday");
                    setTimeout(() => showTimedAlert("Happy Birthday from To Do Daily 🎂", text, [{ label: "Thank you!", primary: true, action: () => {} }]), 800);
                }
            }
        } catch {}
        // Reminders that fall on today
        try {
            const key = `todoDaily_reminderDay_${email}`, today = dateKey(new Date());
            if (localStorage.getItem(key) !== today) {
                const todays = reminders.filter(r => !r.notified && dateKey(new Date(Number(r.timestamp))) === today && Number(r.timestamp) > Date.now());
                if (todays.length) {
                    localStorage.setItem(key, today);
                    notifyBrowser("Reminders for today", todays.length === 1 ? `Today: ${todays[0].title}` : `You have ${todays.length} reminders today.`, "reminders-today");
                }
            }
        } catch {}
    }
    setupNotifications();
    initializeTaskAlarms(); requestAlarmNotifications(); setInterval(checkTaskAlarms,1000);

    // Clear Data: remove only this user's task/progress/reminder state, preserving account, photo, theme, permissions, and session.
    function clearUserData() {
        // Preserve a custom quote currently used as the profile photo by converting its card into a self-contained SVG image.
        const selectedPhoto = localStorage.getItem(photoKey) || "";
        if (selectedPhoto.startsWith("customquote:")) {
            const quote = getCustomQuotes()[Number(selectedPhoto.split(":")[1])];
            if (quote) {
                const safeQuote = quote.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                const safeAccent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#e50914";
                const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#171717"/><stop offset="1" stop-color="${safeAccent}" stop-opacity=".72"/></linearGradient></defs><rect width="320" height="320" rx="30" fill="url(#bg)"/><text x="26" y="74" font-family="Georgia,serif" font-size="82" fill="${safeAccent}">“</text><rect x="28" y="104" width="46" height="4" rx="2" fill="${safeAccent}"/><foreignObject x="26" y="122" width="268" height="150"><div xmlns="http://www.w3.org/1999/xhtml" style="height:100%;display:flex;align-items:center;justify-content:center;text-align:center;color:#fff;font-family:Inter,Arial,sans-serif;font-size:24px;font-weight:800;overflow-wrap:anywhere;">${safeQuote}</div></foreignObject></svg>`;
                localStorage.setItem(photoKey, `data:image/svg+xml,${encodeURIComponent(svg)}`);
            }
        }

        const keysToRemove = [
            dailyStorageKey, weekTasksKey, ...dayIds.map(day => `${weekTasksKey}_${day}`),
            weeklyKey, dailyLogKey, selectedViewKey, selectedDayKey,
            weeklyChartKey, dailyChartKey, remindersKey, customQuotesKey,
            missedKey, chatKey, chatStateKey,
            lastResetKey, ...dayIds.map(day => `${lastResetKey}_${day}`),
            `todoDaily_alarmNotifPrompt_${email}`, `todoDaily_notificationPrompt_${email}`
        ];
        keysToRemove.forEach(key => localStorage.removeItem(key));
        // Also clear any additional reset-date variants for this exact account only.
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith(`${lastResetKey}_`)) localStorage.removeItem(key);
        }

        // Stop active audio and dismiss any alert surfaces before the page reloads.
        stopAlarmSound();
        activeAlarmTaskId = null;
        if ($("taskAlarmModal")) $("taskAlarmModal").hidden = true;
        $("alertModal").hidden = true;
        $("reminderCalendarModal").hidden = true;
        if (typeof reminders !== "undefined") reminders = [];
        tasks = [];
        lastPraise = -1;
        sessionStorage.setItem(`todoDaily_clearDataToast_${email}`, username);
        closeModal();
        closeProfilePanel();
        window.location.reload();
    }

    $("openClearData").addEventListener("click", () => openModal({
        title: "Clear data?",
        description: `${username}, are you sure you want to clear your data? All your tasks, progress, reminders and alarms will be removed. Your account and profile details will stay.`,
        returnToPanel: true,
        buttons: [
            { label: "Yes", primary: true, action: clearUserData },
            { label: "No", action: closeModal }
        ]
    }));

    const clearedUsername = sessionStorage.getItem(`todoDaily_clearDataToast_${email}`);
    if (clearedUsername !== null) {
        sessionStorage.removeItem(`todoDaily_clearDataToast_${email}`);
        showToast(`Your data has been cleared, ${clearedUsername}. Your account is still here.`, "✓", 4500);
    }
}
