/* PonsID frontend — vanilla JS + ethers v6 */
(() => {
  const { ethers } = window;
  const CFG = window.PONS_CONFIG;
  const CHAIN = CFG.chain;
  const EXPLORER = CHAIN.blockExplorerUrls[0];
  const TEXT_KEYS = [
    ["avatar", "Avatar (image URL)"],
    ["description", "Bio"],
    ["com.twitter", "X / Twitter"],
    ["url", "Website"],
    ["email", "Email"],
  ];

  const ABI = [
    "function totalSupply() view returns (uint256)",
    "function isValidName(string) pure returns (bool)",
    "function available(string) view returns (bool)",
    "function priceOf(string,uint256) view returns (uint256)",
    "function yearlyPrice(uint256) view returns (uint256)",
    "function tokenIdOf(string) pure returns (uint256)",
    "function labelOf(uint256) view returns (string)",
    "function expiresOf(uint256) view returns (uint64)",
    "function isActive(uint256) view returns (bool)",
    "function resolve(string) view returns (address)",
    "function primaryName(address) view returns (string)",
    "function text(uint256,string) view returns (string)",
    "function tokensOfOwner(address) view returns (uint256[])",
    "function ownerOf(uint256) view returns (address)",
    "function tokenURI(uint256) view returns (string)",
    "function register(string,uint256) payable returns (uint256)",
    "function renew(string,uint256) payable",
    "function setAddr(uint256,address)",
    "function setPrimaryName(uint256)",
    "function setText(uint256,string,string)",
    "error InvalidName()",
    "error NotAvailable()",
    "error InvalidDuration()",
    "error InsufficientPayment()",
    "error NotAuthorized()",
    "error Expired()",
    "error RegistrationClosed()",
  ];
  const ERR_MSG = {
    InvalidName: "Invalid name.",
    NotAvailable: "Name is already taken.",
    InvalidDuration: "Duration must be 1–10 years.",
    InsufficientPayment: "Insufficient payment.",
    NotAuthorized: "You are not the owner of this name.",
    Expired: "This name has expired.",
    RegistrationClosed: "Registration is currently closed.",
  };

  const $ = (id) => document.getElementById(id);
  const hasContract = ethers.isAddress(CFG.contractAddress || "");
  const readProvider = new ethers.JsonRpcProvider(CHAIN.rpcUrls[0], CHAIN.chainId, { staticNetwork: true });
  const reader = hasContract ? new ethers.Contract(CFG.contractAddress, ABI, readProvider) : null;

  const state = { account: null, signer: null, chainOk: false };

  // ------------------------------------------------------------ helpers
  const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "");
  const fmtEth = (wei) => {
    const s = ethers.formatEther(wei);
    const n = Number(s);
    return `${n < 0.0001 ? s : n.toLocaleString("en-US", { maximumFractionDigits: 5 })} ETH`;
  };
  const fmtDate = (ts) =>
    new Date(Number(ts) * 1000).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u : "");
  const validLabel = (s) => /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(s);

  let toastTimer;
  function toast(html, type = "", ms = 5000) {
    const t = $("toast");
    t.className = `toast ${type}`;
    t.innerHTML = html;
    t.hidden = false;
    clearTimeout(toastTimer);
    if (ms) toastTimer = setTimeout(() => (t.hidden = true), ms);
  }
  function errMsg(e) {
    if (e?.code === "ACTION_REJECTED" || e?.info?.error?.code === 4001) return "Transaction rejected.";
    const name = e?.revert?.name;
    if (name && ERR_MSG[name]) return ERR_MSG[name];
    if (e?.code === "INSUFFICIENT_FUNDS") return "Insufficient ETH balance.";
    return e?.shortMessage || e?.message || "Something went wrong.";
  }
  function openModal(html) {
    $("modalBody").innerHTML = html;
    $("modal").hidden = false;
  }
  function closeModal() {
    $("modal").hidden = true;
  }

  // ------------------------------------------------------------- wallet
  async function ensureChain() {
    const hex = "0x" + CHAIN.chainId.toString(16);
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      if (e.code === 4902 || e?.data?.originalError?.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: hex, chainName: CHAIN.chainName, rpcUrls: CHAIN.rpcUrls, blockExplorerUrls: CHAIN.blockExplorerUrls, nativeCurrency: CHAIN.nativeCurrency }],
        });
      } else throw e;
    }
  }

  async function refreshWallet() {
    if (!window.ethereum) return;
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    const chainId = parseInt(await window.ethereum.request({ method: "eth_chainId" }), 16);
    state.account = accounts[0] ? ethers.getAddress(accounts[0]) : null;
    state.chainOk = chainId === CHAIN.chainId;
    state.signer = state.account ? await new ethers.BrowserProvider(window.ethereum).getSigner() : null;
    $("networkBanner").hidden = !state.account || state.chainOk;
    const btn = $("connectBtn");
    if (state.account) {
      btn.textContent = short(state.account);
      btn.classList.replace("btn-primary", "btn-ghost");
      if (reader) {
        reader.primaryName(state.account).then((n) => n && (btn.textContent = `${n}.pons`)).catch(() => {});
      }
    } else {
      btn.textContent = "Connect Wallet";
      btn.classList.replace("btn-ghost", "btn-primary");
    }
  }

  async function connect() {
    if (!window.ethereum) {
      toast('No wallet found. Install <a href="https://metamask.io" target="_blank" rel="noopener">MetaMask</a> or another EVM wallet.', "error");
      return false;
    }
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      await ensureChain();
      await refreshWallet();
      return true;
    } catch (e) {
      toast(errMsg(e), "error");
      return false;
    }
  }

  async function writer() {
    if (!hasContract) throw new Error("The contract hasn't been deployed yet.");
    if (!state.account && !(await connect())) throw { code: "ACTION_REJECTED" };
    if (!state.chainOk) {
      await ensureChain();
      await refreshWallet();
    }
    return new ethers.Contract(CFG.contractAddress, ABI, state.signer);
  }

  async function sendTx(fn, label) {
    try {
      const c = await writer();
      toast(`⏳ Confirm in your wallet: ${esc(label)}…`, "", 0);
      const tx = await fn(c);
      toast(`⏳ Waiting for confirmation… <a href="${EXPLORER}/tx/${tx.hash}" target="_blank" rel="noopener">view tx</a>`, "", 0);
      await tx.wait();
      toast(`✅ Success: ${esc(label)}. <a href="${EXPLORER}/tx/${tx.hash}" target="_blank" rel="noopener">view tx</a>`, "ok", 7000);
      refreshWallet();
      return true;
    } catch (e) {
      console.error(e);
      toast(errMsg(e), "error");
      return false;
    }
  }

  // ------------------------------------------------------------- search
  let searchSeq = 0;
  async function search(raw) {
    const label = raw.trim().toLowerCase().replace(/\.pons$/, "");
    const hint = $("searchHint");
    const box = $("result");
    hint.classList.remove("error");
    if (!label) return (box.hidden = true);
    if (!validLabel(label)) {
      hint.textContent = "Names may only contain lowercase a–z, 0–9 and hyphens (not at the start or end), max 32 characters.";
      hint.classList.add("error");
      box.hidden = true;
      return;
    }
    hint.textContent = "Lowercase letters a–z, numbers 0–9 and hyphens (-). Max 32 characters.";
    if (!reader) {
      box.hidden = false;
      box.innerHTML = `<div class="result-head"><span class="result-name">${esc(label)}.pons</span></div><p class="muted">The contract hasn't been deployed yet, so availability can't be checked.</p>`;
      return;
    }
    const seq = ++searchSeq;
    box.hidden = false;
    box.innerHTML = `<div class="result-head"><span class="result-name">${esc(label)}.pons</span><span class="badge muted">Checking…</span></div>`;
    try {
      const avail = await reader.available(label);
      if (seq !== searchSeq) return;
      if (avail) renderAvailable(label);
      else {
        const id = await reader.tokenIdOf(label);
        const [owner, exp] = await Promise.all([reader.ownerOf(id), reader.expiresOf(id)]);
        if (seq !== searchSeq) return;
        box.innerHTML = `
          <div class="result-head"><span class="result-name">${esc(label)}.pons</span><span class="badge badge-no">Taken</span></div>
          <div class="result-body">
            <div class="muted">Owner <b style="color:var(--text)">${short(owner)}</b> · expires ${fmtDate(exp)}</div>
            <a class="btn btn-ghost btn-sm" href="#/name/${encodeURIComponent(label)}">View profile</a>
          </div>`;
      }
    } catch (e) {
      console.error(e);
      box.innerHTML = `<p class="muted">Could not connect to Robinhood Chain. Please try again.</p>`;
    }
  }

  async function renderAvailable(label) {
    const box = $("result");
    let years = 1;
    const yearly = await reader.priceOf(label, 1);
    const draw = () => {
      box.innerHTML = `
        <div class="result-head"><span class="result-name">${esc(label)}.pons</span><span class="badge badge-ok">Available</span></div>
        <div class="result-body">
          <div class="years"><button data-y="-1" aria-label="Decrease">−</button><span>${years} year${years > 1 ? "s" : ""}</span><button data-y="1" aria-label="Increase">+</button></div>
          <div class="total">${fmtEth(yearly * BigInt(years))}<small>+ gas fee</small></div>
          <button class="btn btn-primary" id="registerBtn">Register</button>
        </div>`;
      box.querySelectorAll("[data-y]").forEach((b) =>
        b.addEventListener("click", () => {
          years = Math.min(10, Math.max(1, years + Number(b.dataset.y)));
          draw();
        })
      );
      $("registerBtn").addEventListener("click", async (ev) => {
        ev.target.disabled = true;
        const ok = await sendTx(
          async (c) => c.register(label, years, { value: await c.priceOf(label, years) }),
          `register ${label}.pons`
        );
        ev.target.disabled = false;
        if (ok) {
          loadStats();
          location.hash = "#/names";
        }
      });
    };
    draw();
  }

  // --------------------------------------------------------- home data
  async function loadStats() {
    if (!reader) return;
    try {
      $("statTotal").textContent = Number(await reader.totalSupply()).toLocaleString("en-US");
    } catch {}
  }
  async function loadPrices() {
    if (!reader) return;
    try {
      const prices = await Promise.all([0, 1, 2, 3, 4].map((i) => reader.yearlyPrice(i)));
      document.querySelectorAll("[data-price]").forEach((el) => (el.textContent = fmtEth(prices[el.dataset.price])));
    } catch {}
  }

  // ------------------------------------------------------------ my names
  function decodeTokenImage(uri) {
    try {
      const json = JSON.parse(atob(uri.split(",")[1]));
      return json.image;
    } catch {
      return "";
    }
  }

  async function loadMyNames() {
    const grid = $("namesGrid");
    const sub = $("namesSub");
    grid.innerHTML = "";
    if (!state.account) {
      sub.textContent = "Connect your wallet to see your names.";
      grid.innerHTML = `<div class="empty card"><button class="btn btn-primary" id="namesConnect">Connect Wallet</button></div>`;
      $("namesConnect").onclick = async () => (await connect()) && loadMyNames();
      return;
    }
    if (!reader) {
      sub.textContent = "The contract hasn't been deployed yet.";
      return;
    }
    sub.textContent = `Wallet ${short(state.account)}`;
    grid.innerHTML = `<div class="empty muted">Loading…</div>`;
    try {
      const [ids, primary] = await Promise.all([reader.tokensOfOwner(state.account), reader.primaryName(state.account)]);
      if (!ids.length) {
        grid.innerHTML = `<div class="empty card"><p class="muted">You don't have any .pons names yet.</p><a class="btn btn-primary" href="#/">Search for a name</a></div>`;
        return;
      }
      const items = await Promise.all(
        ids.map(async (id) => {
          const [label, exp, uri] = await Promise.all([reader.labelOf(id), reader.expiresOf(id), reader.tokenURI(id)]);
          return { id, label, exp, img: decodeTokenImage(uri) };
        })
      );
      const now = Date.now() / 1000;
      grid.innerHTML = items
        .map(({ id, label, exp, img }) => {
          const expired = Number(exp) < now;
          return `
          <div class="card name-card">
            <div class="nft">${img ? `<img src="${img}" alt="${esc(label)}.pons" />` : ""}</div>
            <div class="row"><b>${esc(label)}.pons</b>${label === primary ? '<span class="tag">Primary</span>' : ""}</div>
            <div class="row muted"><span>${expired ? "Expired" : "Expires"}</span><span style="color:${expired ? "var(--red)" : "inherit"}">${fmtDate(exp)}</span></div>
            <div class="actions">
              ${label !== primary && !expired ? `<button class="btn btn-ghost btn-sm" data-act="primary" data-id="${id}" data-label="${esc(label)}">Set as primary</button>` : ""}
              <button class="btn btn-ghost btn-sm" data-act="renew" data-label="${esc(label)}">Renew</button>
              ${!expired ? `<button class="btn btn-ghost btn-sm" data-act="edit" data-id="${id}" data-label="${esc(label)}">Edit profile</button>` : ""}
              <a class="btn btn-ghost btn-sm" href="#/name/${encodeURIComponent(label)}">View</a>
            </div>
          </div>`;
        })
        .join("");
      grid.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => onNameAction(b.dataset)));
    } catch (e) {
      console.error(e);
      grid.innerHTML = `<div class="empty muted">Failed to load data from Robinhood Chain.</div>`;
    }
  }

  async function onNameAction({ act, id, label }) {
    if (act === "primary") {
      if (await sendTx((c) => c.setPrimaryName(id), `set primary ${label}.pons`)) loadMyNames();
    } else if (act === "renew") {
      openRenew(label);
    } else if (act === "edit") {
      openEdit(id, label);
    }
  }

  async function openRenew(label) {
    const yearly = await reader.priceOf(label, 1);
    openModal(`
      <h3>Renew ${esc(label)}.pons</h3>
      <div class="field"><label>Duration (years)</label><input id="renewYears" type="number" min="1" max="10" value="1" /></div>
      <p class="muted">Total: <b id="renewTotal" style="color:var(--text)">${fmtEth(yearly)}</b></p>
      <button class="btn btn-primary" id="renewGo" style="width:100%">Renew</button>`);
    const inp = $("renewYears");
    const yrs = () => Math.min(10, Math.max(1, parseInt(inp.value, 10) || 1));
    inp.oninput = () => ($("renewTotal").textContent = fmtEth(yearly * BigInt(yrs())));
    $("renewGo").onclick = async (ev) => {
      ev.target.disabled = true;
      const y = yrs();
      const ok = await sendTx(async (c) => c.renew(label, y, { value: await c.priceOf(label, y) }), `renew ${label}.pons`);
      ev.target.disabled = false;
      if (ok) {
        closeModal();
        loadMyNames();
      }
    };
  }

  async function openEdit(id, label) {
    openModal(`<h3>Edit ${esc(label)}.pons</h3><p class="muted">Loading…</p>`);
    const [addr, ...vals] = await Promise.all([reader.resolve(label), ...TEXT_KEYS.map(([k]) => reader.text(id, k))]);
    openModal(`
      <h3>Edit ${esc(label)}.pons</h3>
      <p class="muted" style="font-size:14px">Each change is sent as a separate transaction.</p>
      <div class="field"><label>Resolves to (address)</label><input id="f-addr" value="${esc(addr)}" spellcheck="false" /></div>
      ${TEXT_KEYS.map(([k, l], i) => `<div class="field"><label>${l}</label><input data-key="${k}" data-old="${esc(vals[i])}" value="${esc(vals[i])}" /></div>`).join("")}
      <button class="btn btn-primary" id="editGo" style="width:100%">Save</button>`);
    $("editGo").onclick = async (ev) => {
      ev.target.disabled = true;
      const newAddr = $("f-addr").value.trim();
      if (newAddr.toLowerCase() !== addr.toLowerCase()) {
        if (!ethers.isAddress(newAddr)) {
          toast("Invalid address.", "error");
          ev.target.disabled = false;
          return;
        }
        if (!(await sendTx((c) => c.setAddr(id, newAddr), "update address"))) return (ev.target.disabled = false);
      }
      for (const inp of document.querySelectorAll("[data-key]")) {
        if (inp.value !== inp.dataset.old) {
          if (!(await sendTx((c) => c.setText(id, inp.dataset.key, inp.value.trim()), `save ${inp.dataset.key}`)))
            return (ev.target.disabled = false);
        }
      }
      closeModal();
      loadMyNames();
    };
  }

  // ------------------------------------------------------------- profile
  async function loadProfile(label) {
    const el = $("profile");
    if (!reader) return (el.innerHTML = `<p class="muted">The contract hasn't been deployed yet.</p>`);
    if (!validLabel(label)) return (el.innerHTML = `<p class="muted">Invalid name.</p>`);
    el.innerHTML = `<p class="muted">Loading ${esc(label)}.pons…</p>`;
    try {
      const id = await reader.tokenIdOf(label);
      const avail = await reader.available(label);
      let owner;
      try {
        owner = await reader.ownerOf(id);
      } catch {}
      if (!owner || avail) {
        el.innerHTML = `<div class="profile card"><h1>${esc(label)}.pons</h1><p>This name is still available!</p><a class="btn btn-primary" href="#/" id="claimLink">Register it now</a></div>`;
        $("claimLink").onclick = () => setTimeout(() => {
          $("searchInput").value = label;
          search(label);
        }, 50);
        return;
      }
      const [addr, exp, uri, ...vals] = await Promise.all([
        reader.resolve(label),
        reader.expiresOf(id),
        reader.tokenURI(id),
        ...TEXT_KEYS.map(([k]) => reader.text(id, k)),
      ]);
      const t = Object.fromEntries(TEXT_KEYS.map(([k], i) => [k, vals[i]]));
      const avatar = safeUrl(t.avatar) || decodeTokenImage(uri);
      const tw = t["com.twitter"].replace(/^@/, "");
      const rows = [
        ["Resolves to", addr !== ethers.ZeroAddress ? `<a href="${EXPLORER}/address/${addr}" target="_blank" rel="noopener">${addr}</a>` : "—"],
        ["Owner", `<a href="${EXPLORER}/address/${owner}" target="_blank" rel="noopener">${owner}</a>`],
        ["Expires", fmtDate(exp)],
        ["Token ID", `<a href="${EXPLORER}/token/${CFG.contractAddress}/instance/${id}" target="_blank" rel="noopener">${short(id.toString())}</a>`],
      ];
      if (tw) rows.push(["X / Twitter", `<a href="https://x.com/${encodeURIComponent(tw)}" target="_blank" rel="noopener">@${esc(tw)}</a>`]);
      if (safeUrl(t.url)) rows.push(["Website", `<a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.url)}</a>`]);
      if (t.email) rows.push(["Email", esc(t.email)]);
      el.innerHTML = `
        <div class="profile">
          <div class="profile-head">
            <img src="${esc(avatar)}" alt="" />
            <div><h1>${esc(label)}.pons</h1>${t.description ? `<p class="muted">${esc(t.description)}</p>` : ""}</div>
          </div>
          <div class="card"><dl class="kv">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></div>
        </div>`;
    } catch (e) {
      console.error(e);
      el.innerHTML = `<p class="muted">Failed to load profile.</p>`;
    }
  }

  // -------------------------------------------------------------- router
  function route() {
    const h = location.hash || "#/";
    const [, path = "", anchor] = h.match(/^#\/?([^#]*)(?:#(.*))?$/) || [];
    document.querySelectorAll(".view").forEach((v) => (v.hidden = true));
    document.querySelectorAll(".nav-links a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === h));
    $("navLinks").classList.remove("open");
    if (path === "names") {
      $("view-names").hidden = false;
      loadMyNames();
      window.scrollTo(0, 0);
    } else if (path.startsWith("name/")) {
      $("view-profile").hidden = false;
      loadProfile(decodeURIComponent(path.slice(5)).toLowerCase());
      window.scrollTo(0, 0);
    } else {
      $("view-home").hidden = false;
      if (anchor) document.getElementById(anchor)?.scrollIntoView();
      else window.scrollTo(0, 0);
    }
  }

  // ---------------------------------------------------------------- init
  $("year").textContent = new Date().getFullYear();
  $("configBanner").hidden = hasContract;
  if (hasContract) $("contractLink").href = `${EXPLORER}/address/${CFG.contractAddress}`;
  else $("contractLink").hidden = true;

  $("connectBtn").addEventListener("click", async () => {
    if (state.account) location.hash = "#/names";
    else if (await connect()) route();
  });
  $("switchBtn").addEventListener("click", async () => {
    try {
      await ensureChain();
      await refreshWallet();
    } catch (e) {
      toast(errMsg(e), "error");
    }
  });
  $("menuBtn").addEventListener("click", () => $("navLinks").classList.toggle("open"));
  $("modalClose").addEventListener("click", closeModal);
  $("modal").addEventListener("click", (e) => e.target.id === "modal" && closeModal());
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeModal());

  const input = $("searchInput");
  let debounce;
  input.addEventListener("input", () => {
    input.value = input.value.toLowerCase();
    clearTimeout(debounce);
    debounce = setTimeout(() => search(input.value), 400);
  });
  $("searchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(debounce);
    search(input.value);
  });

  if (window.ethereum) {
    window.ethereum.on?.("accountsChanged", () => refreshWallet().then(route));
    window.ethereum.on?.("chainChanged", () => refreshWallet());
  }

  window.addEventListener("hashchange", route);
  refreshWallet().finally(route);
  loadStats();
  loadPrices();
})();
