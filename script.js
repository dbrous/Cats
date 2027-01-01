{
const $ = id => document.getElementById(id);

// Prices are sample figures. Memory (GB per GPU) is from NVIDIA documentation.
const GPUS = [
  { id: 'B200', mem: 180, price: 5.5, use: 'Largest training runs' },
  { id: 'H200', mem: 141, price: 3.5, use: 'Large model inference' },
  { id: 'H100', mem: 80, price: 2.9, use: 'General training' },
  { id: 'L40S', mem: 48, price: 1.5, use: 'Small models and images' },
];
const usd = (n, d = 0) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: d, maximumFractionDigits: d });

/* Data hall: 8 x 8 isometric racks, one per eight-GPU node */
const A = 36, B = 18, H = 62, S = 0.74; // half tile width, half tile height, rack height, footprint
const racks = [];
for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
  const x = 320 + (c - r) * A, y = 108 + (c + r) * B, a = A * S, b = B * S;
  let leds = '';
  for (let k = 0; k < 5; k++) {
    const t = y - H + 12 + k * 10;
    leds += `M${x - a + 5} ${t + 2.5}L${x - 5} ${t + b - 2.5}`;
  }
  racks.push(`<g><path fill="var(--l)" d="M${x - a} ${y - H}L${x} ${y - H + b}V${y + b}L${x - a} ${y}z"/>` +
    `<path fill="var(--r)" d="M${x + a} ${y - H}L${x} ${y - H + b}V${y + b}L${x + a} ${y}z"/>` +
    `<path fill="var(--top)" d="M${x} ${y - H - b}L${x + a} ${y - H}L${x} ${y - H + b}L${x - a} ${y - H}z"/>` +
    `<path stroke="var(--led)" stroke-width="2.5" stroke-dasharray="9 3 3 3" d="${leds}"/></g>`);
}
$('hall').innerHTML = racks.join('');
const rackEls = [...$('hall').children];

$('gpu').innerHTML = GPUS.map(g => `<option>${g.id}</option>`).join('');
$('gpu').value = 'H200';
$('gpus').innerHTML = GPUS.map(g =>
  `<button type="button" data-id="${g.id}"><span><strong>${g.id}</strong><small>${g.use}</small></span>` +
  `<span class="mem"><i style="width:${g.mem / 180 * 82}%"></i>${g.mem} GB</span>` +
  `<span class="rate">${usd(g.price, 2)}<small>per GPU hour</small></span></button>`).join('');

/* Keep a draft in this tab so a reload does not lose it */
const FIELDS = ['gpu', 'term', 'size', 'name', 'email', 'project'];
const save = () => { try { sessionStorage.setItem('draft', JSON.stringify(FIELDS.map(f => $(f).value))); } catch {} };
try { (JSON.parse(sessionStorage.getItem('draft')) || []).forEach((v, i) => { $(FIELDS[i]).value = v; }); } catch {}

let summary = '';
function estimate() {
  const g = GPUS.find(x => x.id === $('gpu').value) || GPUS[1];
  const nodes = +$('size').value, n = nodes * 8, hourly = n * g.price * $('term').value;
  // Fill from the front of the hall
  rackEls.forEach((el, i) => el.classList.toggle('on', i >= 64 - nodes));
  $('hall').setAttribute('aria-label', `Data hall with ${nodes} of 64 racks in use`);
  $('count').textContent = `${n} GPUs`;
  $('cost').innerHTML = `<b>${usd(hourly)}/hr</b>${usd(hourly * 730)} per month, sample price`;
  summary = `${n} ${g.id} GPUs, ${$('term').selectedOptions[0].text.toLowerCase()}, about ${usd(hourly)} per hour`;
  $('carry').textContent = `Your current estimate: ${summary}. We will include it with your message.`;
  document.querySelectorAll('#gpus button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === g.id));
}
$('sizer').addEventListener('input', () => { estimate(); save(); });
$('sizer').addEventListener('submit', e => e.preventDefault());
$('gpus').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) { $('gpu').value = b.dataset.id; estimate(); save(); }
});
estimate();

/* Menu */
const menu = open => { $('links').classList.toggle('open', open); $('menu').setAttribute('aria-expanded', open); };
$('menu').addEventListener('click', () => menu(!$('links').classList.contains('open')));
$('links').addEventListener('click', e => { if (e.target.closest('a')) menu(false); });
addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); });

/* Code samples */
const CODE = {
  Python: `from openai import OpenAI

client = OpenAI(
    base_url="https://api.solvane.example/v1",
    api_key=os.environ["SOLVANE_API_KEY"],
)

reply = client.chat.completions.create(
    model="your-open-model",
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)`.replace('from', 'import os\nfrom'),
  curl: `curl https://api.solvane.example/v1/chat/completions \\
  -H "Authorization: Bearer $SOLVANE_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "your-open-model",
    "messages": [
      {"role": "user", "content": "Hello"}
    ]
  }'`,
  Cluster: `# cluster.yaml
name: training-run
gpu: H200
nodes: 20
scheduler: slurm
storage:
  shared: 50TB

# Create it
solvane cluster create -f cluster.yaml`,
};
$('tabs').innerHTML = Object.keys(CODE).map(k => `<button type="button" role="tab" id="tab-${k}" aria-controls="panel">${k}</button>`).join('');
const tabs = [...$('tabs').children];
function show(tab) {
  tabs.forEach(t => { t.setAttribute('aria-selected', t === tab); t.tabIndex = t === tab ? 0 : -1; });
  $('sample').textContent = CODE[tab.textContent];
  $('panel').setAttribute('aria-labelledby', tab.id);
}
$('tabs').addEventListener('click', e => { if (e.target.role === 'tab') show(e.target); });
$('tabs').addEventListener('keydown', e => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (d) { const t = tabs[(tabs.indexOf(e.target) + d + tabs.length) % tabs.length]; show(t); t.focus(); }
});
show(tabs[0]);
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('sample').textContent); $('copy').textContent = 'Copied'; }
  catch { $('copy').textContent = 'Select text to copy'; }
  setTimeout(() => { $('copy').textContent = 'Copy'; }, 1800);
});

/* Enquiry: there is no backend, so show the message and say so */
$('enquiry').addEventListener('input', save);
$('enquiry').addEventListener('submit', e => {
  e.preventDefault();
  $('sent').textContent = `Nothing was sent, because this demo has no mailbox. Your enquiry would read:\n\n${$('name').value} (${$('email').value})\n${$('project').value}\nEstimate: ${summary}`;
});

/* Free AI: the model runs in a worker on the visitor's device */
let worker, reply;
const history = [];
const bubble = (cls, text) => {
  const p = document.createElement('p');
  p.className = cls; p.textContent = text;
  $('log').append(p); $('log').scrollTop = $('log').scrollHeight;
  return p;
};
function failed(detail) {
  console.error('Free AI:', detail);
  worker?.terminate(); worker = null;
  if (reply) { reply.textContent = reply.textContent || 'No reply. Load the model again and resend.'; reply = null; history.pop(); }
  $('ask').hidden = true; $('loader').hidden = false; $('bar').hidden = true;
  $('load').disabled = false; $('load').textContent = 'Try again';
  $('status').textContent = 'The model could not load or run here. Check your connection, or open the site on its own web address in a recent desktop browser. Embedded previews block the download.';
}
$('load').addEventListener('click', () => {
  $('load').disabled = true;
  $('status').textContent = 'Starting download';
  try { worker = new Worker('ai-worker.js', { type: 'module' }); } catch (e) { return failed(e); }
  worker.onerror = e => failed(e.message || 'Worker failed to start');
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      $('bar').hidden = false; $('bar').value = data.loaded / data.total * 100;
      $('status').textContent = `Downloaded ${Math.round(data.loaded / 1e6)} of ${Math.round(data.total / 1e6)} MB`;
    } else if (data.type === 'ready') {
      $('loader').hidden = true; $('ask').hidden = false; $('send').disabled = false; $('prompt').focus();
    } else if (data.type === 'token' && reply) {
      if (!reply.dataset.live) { reply.textContent = ''; reply.dataset.live = 1; }
      reply.textContent += data.text; $('log').scrollTop = $('log').scrollHeight;
    } else if (data.type === 'done') {
      history.push({ role: 'assistant', content: reply.textContent });
      reply = null; $('send').disabled = false;
    } else if (data.type === 'error') failed(data.message);
  };
  worker.postMessage({ type: 'load' });
});
$('ask').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('prompt').value.trim();
  if (!text || reply) return;
  bubble('me', text); $('prompt').value = '';
  history.push({ role: 'user', content: text });
  reply = bubble('bot', 'Thinking'); $('send').disabled = true;
  worker.postMessage({ type: 'ask', messages: history.slice(-7) });
});
$('prompt').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('ask').requestSubmit(); }
});
}
