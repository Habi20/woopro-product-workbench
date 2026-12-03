/* Supplier Arrivals Dashboard & Listing Workspace */
(function () {
    'use strict';

    const state = {
        tab: 'all',
        query: '',
        products: [],
        currentProductId: null,
        detail: null,
        selectedVariantIds: new Set(),
        selectedImageIds: new Set(),
        dirty: false,
        autosaveTimer: null,
        seoProfile: '',
        seoProfileVersion: '',
        seoGeneratedAt: '',
        focusKeyphrase: '',
    };

    const $ = (id) => document.getElementById(id);

    // ---------- View switching ----------
    document.querySelectorAll('#view-tabs .nav-link').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#view-tabs .nav-link').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const view = btn.dataset.view;
            $('scraper-view').style.display = view === 'scraper' ? '' : 'none';
            $('dashboard-view').style.display = view === 'dashboard' ? '' : 'none';
            if (view === 'dashboard') {
                loadProducts();
                loadAlerts();
                pollSyncStatus();
            }
        });
    });

    // ---------- API helpers ----------
    async function api(url, options = {}) {
        const res = await fetch(url, {
            headers: { 'Content-Type': 'application/json' },
            ...options,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        return data;
    }

    // ---------- Products table ----------
    async function loadProducts() {
        const params = new URLSearchParams({ tab: state.tab, q: state.query });
        const res = await api(`/api/dashboard/products?${params}`);
        state.products = res.data.products;
        renderCounts(res.data.counts);
        renderProducts();
    }

    function renderCounts(counts) {
        for (const key of ['all', 'hechter', 'boston', 'saved', 'listed', 'needs_review']) {
            const el = $(`cnt-${key}`);
            if (el) el.textContent = counts[key] ?? 0;
        }
    }

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    }

    function fmtDate(iso) {
        if (!iso) return '—';
        return iso.replace('T', ' ').slice(0, 16);
    }

    function statusBadge(p) {
        if (p.missing_since) return '<span class="badge bg-danger">Missing</span>';
        if (p.listing_status === 'listed') return '<span class="badge bg-success">Listed</span>';
        if (p.listing_status === 'saved') return '<span class="badge bg-info text-dark">Saved</span>';
        if (p.listing_status === 'skipped') return '<span class="badge bg-secondary">Skipped</span>';
        if (p.arrival_type === 'new_arrival') return '<span class="badge bg-primary">New arrival</span>';
        return '<span class="badge bg-light text-dark border">Pending</span>';
    }

    function renderProducts() {
        const tbody = $('dash-products-body');
        if (!state.products.length) {
            tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted p-4">No products found.</td></tr>';
            return;
        }
        tbody.innerHTML = state.products.map(p => `
            <tr>
                <td>${p.image_count ? `<img src="" data-src="" alt="" style="width:44px;height:56px;object-fit:cover;border-radius:4px;" loading="lazy" onerror="this.style.display='none'">` : ''}</td>
                <td>
                    <strong>${esc(p.title)}</strong><br>
                    <small class="text-muted">${esc(p.handle)}</small>
                    ${p.supplier_created_at ? `<br><small class="text-muted">Supplier created: ${fmtDate(p.supplier_created_at)}</small>` : ''}
                </td>
                <td>${esc(p.supplier)}</td>
                <td>${esc(p.style_ref)}<br><small class="text-muted">${esc(p.colour)}</small></td>
                <td>$${esc(p.price_min)}${p.compare_at_min && p.compare_at_min !== p.price_min ? ` <s class="text-muted">$${esc(p.compare_at_min)}</s>` : ''}</td>
                <td><small>${p.available_count}/${p.variant_count} variants</small>${p.missing_since ? '<br><small class="text-danger">missing since ' + fmtDate(p.missing_since) + '</small>' : ''}</td>
                <td><small>${fmtDate(p.first_seen_at)}</small></td>
                <td><small>${fmtDate(p.last_successfully_checked_at || p.last_seen_at)}</small></td>
                <td>${statusBadge(p)}</td>
                <td><button class="btn btn-sm btn-outline-primary" onclick="Dashboard.openWorkspace(${p.id})">Open</button></td>
            </tr>
        `).join('');
    }

    // ---------- Alerts ----------
    async function loadAlerts() {
        try {
            const res = await api('/api/dashboard/alerts');
            const alerts = res.data;
            const box = $('dash-alerts');
            if (!alerts.length) {
                box.innerHTML = '';
                return;
            }
            const labels = {
                new_product: 'New product', price_change: 'Price change',
                availability_change: 'Availability change', content_change: 'Content change',
                missing_after_scan: 'Missing after scan',
            };
            box.innerHTML = `<div class="alert alert-warning py-2">
                <strong><i class="bi bi-exclamation-triangle"></i> ${alerts.length} unacknowledged change(s)</strong>
                <button class="btn btn-sm btn-outline-dark float-end" id="dash-ack-all">Acknowledge all</button>
                <div class="small mt-1" style="max-height:120px;overflow-y:auto;">
                ${alerts.slice(0, 30).map(a => `
                    <div>• <strong>${esc(labels[a.change_type] || a.change_type)}</strong> — ${esc(a.title)} (${esc(a.supplier)})
                    ${a.old_value ? ` <span class="text-muted">${esc(String(a.old_value).slice(0,60))} → ${esc(String(a.new_value ?? '').slice(0,60))}</span>` : ''}
                    <small class="text-muted">${fmtDate(a.detected_at)}</small></div>`).join('')}
                </div></div>`;
            $('dash-ack-all').addEventListener('click', async () => {
                await api('/api/dashboard/alerts/acknowledge', { method: 'POST', body: '{}' });
                loadAlerts(); loadProducts();
            });
        } catch (e) { /* non-fatal */ }
    }

    // ---------- Sync ----------
    async function startSync(supplier) {
        try {
            await api('/api/dashboard/sync', { method: 'POST', body: JSON.stringify({ supplier }) });
            $('dash-sync-status').textContent = `Syncing ${supplier}...`;
            pollSyncStatus();
        } catch (e) {
            $('dash-sync-status').textContent = `Sync error: ${e.message}`;
        }
    }

    let syncPoll = null;
    function pollSyncStatus() {
        if (syncPoll) return;
        syncPoll = setInterval(async () => {
            try {
                const res = await api('/api/dashboard/sync-status');
                const s = res.data;
                if (s.running) {
                    $('dash-sync-status').textContent = `Syncing ${s.supplier || ''}...`;
                } else if (s.result) {
                    const summary = s.result.map(r =>
                        `${r.supplier}: ${r.status === 'complete' ? `${r.seen} seen, ${r.new} new, ${r.changed} changed` : 'FAILED - ' + r.error}`
                    ).join(' | ');
                    $('dash-sync-status').textContent = summary;
                    s.result = null;
                    loadProducts();
                    loadAlerts();
                    clearInterval(syncPoll);
                    syncPoll = null;
                }
            } catch (e) { /* ignore */ }
        }, 3000);
    }

    $('dash-sync-all').addEventListener('click', () => startSync('all'));
    $('dash-sync-hechter').addEventListener('click', () => startSync('Hechter Paris'));
    $('dash-sync-boston').addEventListener('click', () => startSync('Boston Clothing'));

    // ---------- Tabs / search ----------
    document.querySelectorAll('#dash-tabs .nav-link').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('#dash-tabs .nav-link').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.tab = btn.dataset.tab;
            loadProducts();
        });
    });

    let searchTimer = null;
    $('dash-search').addEventListener('input', (e) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            state.query = e.target.value.trim();
            loadProducts();
        }, 350);
    });

    // ---------- Next pending ----------
    $('dash-next-pending').addEventListener('click', async () => {
        const res = await api('/api/dashboard/next-pending');
        if (res.data.product_id) openWorkspace(res.data.product_id);
        else alert('No pending products.');
    });

    // ---------- CSV import ----------
    $('dash-import-csv').addEventListener('click', () => $('dash-csv-input').click());
    $('dash-csv-input').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/dashboard/import-csv', { method: 'POST', body: fd });
        const data = await res.json();
        alert(data.success ? `Imported ${data.data.imported} SKUs.` : `Import failed: ${data.error}`);
        e.target.value = '';
    });

    // ---------- Workspace ----------
    async function openWorkspace(productId) {
        state.currentProductId = productId;
        state.dirty = false;
        const res = await api(`/api/dashboard/product/${productId}`);
        state.detail = res.data;
        renderWorkspace();
        $('dash-workspace').style.display = '';
        $('dash-workspace').scrollIntoView({ behavior: 'smooth' });
    }
    window.Dashboard = { openWorkspace };

    function renderWorkspace() {
        const { product: p, variants, images, listing, duplicates } = state.detail;

        // Left panel - supplier info
        $('ws-supplier-info').innerHTML = `
            <h6 class="mb-1">${esc(p.title)}</h6>
            <div class="small">
                <div><strong>Supplier:</strong> ${esc(p.supplier)}</div>
                <div><strong>Style ref:</strong> ${esc(p.style_ref)}</div>
                <div><strong>Colour:</strong> ${esc(p.colour)}</div>
                <div><strong>Type:</strong> ${esc(p.product_type)}</div>
                <div><strong>Vendor:</strong> ${esc(p.vendor)}</div>
                <div><strong>Supplier price:</strong> $${esc(p.price_min)}${p.compare_at_min && p.compare_at_min !== p.price_min ? ` (was $${esc(p.compare_at_min)})` : ''}</div>
                <div><strong>Availability:</strong> ${p.available_count}/${p.variant_count} variants available</div>
                <div><strong>First seen:</strong> ${fmtDate(p.first_seen_at)}</div>
                <div><strong>Last checked:</strong> ${fmtDate(p.last_successfully_checked_at || p.last_seen_at)}</div>
                ${p.missing_since ? `<div class="text-danger"><strong>Missing since:</strong> ${fmtDate(p.missing_since)}</div>` : ''}
            </div>
            <div class="small mt-2 text-muted" style="max-height:140px;overflow-y:auto;">${esc(p.description_text || '').slice(0, 800)}</div>`;
        $('ws-source-link').href = p.url;

        // Images with selection
        state.selectedImageIds = new Set((listing?.selected_image_ids || images.map(i => i.id)));
        $('ws-images').innerHTML = images.map(img => `
            <div class="position-relative">
                <img src="${esc(img.src)}" style="width:90px;height:110px;object-fit:cover;border-radius:6px;cursor:pointer;border:3px solid ${state.selectedImageIds.has(img.id) ? '#0d6efd' : 'transparent'}" onclick="Dashboard.toggleImage(${img.id})">
            </div>`).join('') || '<small class="text-muted">No images</small>';

        // Variants table with size selection
        state.selectedVariantIds = new Set(listing?.selected_variant_ids || []);
        $('ws-variants').innerHTML = `
            <table class="table table-sm mb-0">
                <thead><tr><th></th><th>Size</th><th>Colour</th><th>SKU</th><th>Barcode</th><th>Price</th><th>Avail</th></tr></thead>
                <tbody>${variants.map(v => `
                    <tr>
                        <td><input type="checkbox" ${state.selectedVariantIds.has(v.id) ? 'checked' : ''} onchange="Dashboard.toggleVariant(${v.id}, this.checked)"></td>
                        <td>${esc(v.size || v.option1 || '')}</td>
                        <td>${esc(v.colour || v.option2 || '')}</td>
                        <td><small>${esc(v.sku || '—')}</small></td>
                        <td><small>${esc(v.barcode || '—')}</small></td>
                        <td><small>$${esc(v.price)}</small></td>
                        <td>${v.available ? '<span class="badge bg-success">Yes</span>' : '<span class="badge bg-secondary">No</span>'}</td>
                    </tr>`).join('')}</tbody>
            </table>`;

        // Duplicates
        const dupes = duplicates || [];
        $('dash-duplicates').innerHTML = dupes.length ? `
            <div class="alert alert-warning py-2 mb-0">
                <strong><i class="bi bi-exclamation-diamond"></i> Possible duplicates:</strong>
                ${dupes.slice(0, 10).map(d => `
                    <div class="small">• <span class="badge bg-${d.type === 'similar_title' ? 'secondary' : 'danger'}">${esc(d.type.replace(/_/g, ' '))}</span>
                    ${esc(d.matched)} — ${esc(d.title)} ${d.supplier ? `(${esc(d.supplier)})` : ''}
                    ${d.product_id ? `<a href="#" onclick="Dashboard.openWorkspace(${d.product_id});return false;">view</a>` : ''}</div>`).join('')}
            </div>` : '';

        // Right panel - editable fields (draft values win; supplier refresh never overwrites)
        $('ws-title').value = listing?.listing_title || p.title || '';
        $('ws-description').value = listing?.listing_description || p.body_html || '';
        $('ws-features').value = Array.isArray(listing?.features) ? listing.features.join('\n') : (listing?.features || '');
        $('ws-category').value = listing?.category || p.product_type || '';
        $('ws-tags').value = listing?.tags || p.tags || '';
        $('ws-price').value = listing?.my_price || '';
        $('ws-dest-url').value = listing?.destination_url || '';
        $('ws-seo-title').value = listing?.seo_title || '';
        $('ws-seo-desc').value = listing?.seo_description || '';
        $('ws-meta-title').value = listing?.meta_title || '';
        $('ws-meta-desc').value = listing?.meta_description || '';
        state.seoProfile = listing?.seo_profile || '';
        state.seoProfileVersion = listing?.seo_profile_version || '';
        state.seoGeneratedAt = listing?.generated_at || '';
        state.focusKeyphrase = listing?.focus_keyphrase || '';
        $('ws-seo-trace').textContent = listing?.seo_profile ?
            `Profile ${listing.seo_profile} v${listing.seo_profile_version || ''}\nFocus keyphrase: ${listing.focus_keyphrase || '(none)'}` : '';
        $('ws-notes').value = listing?.notes || '';
        $('ws-save-status').textContent = listing ? `Draft saved ${fmtDate(listing.updated_at)}` : '';
    }

    Dashboard.toggleImage = (id) => {
        state.selectedImageIds.has(id) ? state.selectedImageIds.delete(id) : state.selectedImageIds.add(id);
        renderWorkspace();
        markDirty();
    };
    Dashboard.toggleVariant = (id, checked) => {
        checked ? state.selectedVariantIds.add(id) : state.selectedVariantIds.delete(id);
        markDirty();
    };

    function markDirty() {
        state.dirty = true;
        $('ws-save-status').textContent = 'Unsaved changes…';
        scheduleAutosave();
    }

    function scheduleAutosave() {
        clearTimeout(state.autosaveTimer);
        state.autosaveTimer = setTimeout(saveDraft, 2000);
    }

    function collectForm() {
        return {
            listing_title: $('ws-title').value,
            listing_description: $('ws-description').value,
            features: $('ws-features').value.split('\n').map(s => s.trim()).filter(Boolean),
            category: $('ws-category').value,
            tags: $('ws-tags').value,
            my_price: $('ws-price').value,
            destination_url: $('ws-dest-url').value,
            seo_title: $('ws-seo-title').value,
            seo_description: $('ws-seo-desc').value,
            meta_title: $('ws-meta-title').value,
            meta_description: $('ws-meta-desc').value,
            seo_profile: state.seoProfile || '',
            seo_profile_version: state.seoProfileVersion || '',
            generated_at: state.seoGeneratedAt || '',
            focus_keyphrase: state.focusKeyphrase || '',
            notes: $('ws-notes').value,
            selected_image_ids: [...state.selectedImageIds],
            selected_variant_ids: [...state.selectedVariantIds],
        };
    }

    async function saveDraft() {
        if (!state.currentProductId) return;
        try {
            await api(`/api/dashboard/listing/${state.currentProductId}/save`, {
                method: 'POST',
                body: JSON.stringify(collectForm()),
            });
            state.dirty = false;
            $('ws-save-status').textContent = `Saved ${new Date().toLocaleTimeString()}`;
        } catch (e) {
            $('ws-save-status').textContent = `Save failed: ${e.message}`;
        }
    }

    // Autosave on any field change
    ['ws-title', 'ws-description', 'ws-features', 'ws-category', 'ws-tags',
     'ws-price', 'ws-dest-url', 'ws-seo-title', 'ws-seo-desc',
     'ws-meta-title', 'ws-meta-desc', 'ws-notes']
        .forEach(id => $(id).addEventListener('input', markDirty));

    $('ws-save').addEventListener('click', saveDraft);

    // Generate SEO fields via existing /api/generate-seo endpoint
    $('ws-generate-seo').addEventListener('click', async () => {
        const p = state.detail?.product;
        if (!p) return;
        const btn = $('ws-generate-seo');
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Generating...';
        try {
            const res = await api('/api/generate-seo', {
                method: 'POST',
                body: JSON.stringify({
                    name: p.title,
                    sku: state.detail.variants?.[0]?.sku || '',
                    product_id: p.id,
                    description: p.body_html || p.description_text || '',
                    vendor: p.vendor || '',
                    product_type: p.product_type || '',
                    tags: (p.tags || '').split(',').map(s => s.trim()).filter(Boolean),
                    price: p.price_min || '',
                    compare_at_price: p.compare_at_min || '',
                    colour: p.colour || state.detail.variants?.[0]?.colour || '',
                    variants: (state.detail.variants || []).map(v => ({
                        price: v.price, compare_at_price: v.compare_at_price, available: v.available,
                    })),
                }),
            });
            $('ws-seo-title').value = res.seo_title || '';
            $('ws-seo-desc').value = res.seo_description || '';
            $('ws-meta-title').value = res.meta_title || '';
            $('ws-meta-desc').value = res.meta_description || '';
            state.seoProfile = res.profile || '';
            state.seoProfileVersion = res.seo_profile_version || '';
            state.seoGeneratedAt = new Date().toISOString();
            state.focusKeyphrase = res.focus_keyphrase || '';
            $('ws-seo-trace').textContent = JSON.stringify(res.trace || {}, null, 2);
            markDirty();
        } catch (e) {
            alert('SEO generation failed: ' + e.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="bi bi-magic"></i> Generate SEO Title, Description & Meta';
        }
    });

    $('ws-copy-title').addEventListener('click', () =>
        navigator.clipboard.writeText($('ws-title').value));
    $('ws-copy-desc').addEventListener('click', () =>
        navigator.clipboard.writeText($('ws-description').value));

    $('ws-download-images').addEventListener('click', async () => {
        const imgs = state.detail?.images || [];
        const selected = imgs.filter(i => state.selectedImageIds.has(i.id));
        const toDownload = (selected.length ? selected : imgs).map(i => i.src).filter(Boolean);
        if (!toDownload.length) {
            $('ws-save-status').textContent = 'No images to download.';
            return;
        }
        const btn = $('ws-download-images');
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Processing...';
        try {
            const res = await api('/api/download-images', {
                method: 'POST',
                body: JSON.stringify({
                    image_urls: toDownload,
                    product_name: state.detail.product.title || 'product',
                    preset: 'ecommerce',
                }),
            });
            const errs = res.data?.errors?.length || 0;
            $('ws-save-status').textContent =
                `Downloaded ${res.original_count} image(s), ${res.resized_count} resized version(s) to output/images/${errs ? ` (${errs} error(s))` : ''}`;
        } catch (e) {
            $('ws-save-status').textContent = `Download failed: ${e.message}`;
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="bi bi-download"></i> Download Selected Images';
        }
    });

    async function setStatus(status) {
        if (!state.currentProductId) return;
        if (state.dirty) await saveDraft();
        await api(`/api/dashboard/listing/${state.currentProductId}/status`, {
            method: 'POST',
            body: JSON.stringify({ status, destination_url: $('ws-dest-url').value || null }),
        });
        return api('/api/dashboard/next-pending');
    }

    $('ws-mark-listed').addEventListener('click', async () => {
        const res = await setStatus('listed');
        $('ws-save-status').textContent = 'Marked as listed.';
        loadProducts(); loadAlerts();
        if (res.data.product_id) openWorkspace(res.data.product_id);
        else $('dash-workspace').style.display = 'none';
    });

    $('ws-skip').addEventListener('click', async () => {
        const res = await setStatus('skipped');
        loadProducts();
        if (res.data.product_id) openWorkspace(res.data.product_id);
        else $('dash-workspace').style.display = 'none';
    });

    $('dash-workspace-close').addEventListener('click', () => {
        if (state.dirty) saveDraft();
        $('dash-workspace').style.display = 'none';
    });

    // Warn before leaving with unsaved changes
    window.addEventListener('beforeunload', (e) => {
        if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
    });
})();
