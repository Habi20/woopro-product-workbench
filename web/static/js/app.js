class ScraperApp {
    constructor() {
        this.pollInterval = null;
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadDownloads();
        this.startPolling();
    }

    bindEvents() {
        document.getElementById('start-btn').addEventListener('click', () => this.startScraping());
        document.getElementById('clear-logs').addEventListener('click', () => this.clearLogs());
        document.getElementById('refresh-downloads').addEventListener('click', () => this.loadDownloads());
        
        // Single product scraper events
        document.getElementById('scrape-single-btn').addEventListener('click', () => this.scrapeSingleProduct());
        document.getElementById('load-example').addEventListener('click', () => this.loadExampleUrl());
        document.getElementById('product-url').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.scrapeSingleProduct();
        });
        
        // Mode toggle events
        document.getElementById('url-mode-btn').addEventListener('click', () => this.switchMode('url'));
        document.getElementById('search-mode-btn').addEventListener('click', () => this.switchMode('search'));
        
        // Search events
        document.getElementById('search-query').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.searchProduct();
        });
        
        // Variants button
        document.getElementById('find-variants-btn').addEventListener('click', () => this.findVariants());
        
        // Sizes button
        document.getElementById('get-sizes-btn').addEventListener('click', () => this.getSizes());
        
        // Image download events
        document.getElementById('download-images-btn').addEventListener('click', () => this.downloadProductImages());
        
        // Preset and format change events
        document.getElementById('size-preset').addEventListener('change', () => this.updatePresetInfo());
        document.getElementById('quality-level').addEventListener('change', () => this.updatePresetInfo());
        document.getElementById('enhance-images').addEventListener('change', () => this.updatePresetInfo());
        
        // Load presets on init
        this.loadPresets();
    }

    async startScraping() {
        try {
            const response = await fetch('/api/start', { method: 'POST' });
            const data = await response.json();
            
            if (response.ok) {
                this.updateStatus('running', 'Scraping in progress...');
                document.getElementById('progress-section').style.display = 'block';
            } else {
                this.showError(data.error || 'Failed to start scraping');
            }
        } catch (error) {
            this.showError('Network error: ' + error.message);
        }
    }

    async pollStatus() {
        try {
            const response = await fetch('/api/status');
            const status = await response.json();
            
            this.updateUI(status);
        } catch (error) {
            console.error('Status poll error:', error);
        }
    }

    updateUI(status) {
        // Update status badge
        const badge = document.getElementById('status-badge');
        const startBtn = document.getElementById('start-btn');
        
        if (status.running) {
            badge.className = 'badge bg-info';
            badge.textContent = 'Running';
            startBtn.disabled = true;
            startBtn.innerHTML = '<i class="bi bi-hourglass-split"></i> Scraping...';
        } else if (status.stage === 'complete') {
            badge.className = 'badge bg-success';
            badge.textContent = 'Complete';
            startBtn.disabled = false;
            startBtn.innerHTML = '<i class="bi bi-check-circle"></i> Completed';
        } else if (status.stage === 'error') {
            badge.className = 'badge bg-danger';
            badge.textContent = 'Error';
            startBtn.disabled = false;
            startBtn.innerHTML = '<i class="bi bi-exclamation-triangle"></i> Error';
        } else {
            badge.className = 'badge bg-secondary';
            badge.textContent = 'Ready';
            startBtn.disabled = false;
            startBtn.innerHTML = '<i class="bi bi-play-fill"></i> Start Scraping';
        }

        // Update progress
        if (status.stage) {
            const stageMap = {
                'hechter': 'Scraping Hechter Paris...',
                'boston': 'Scraping Boston Clothing...',
                'complete': 'Complete!',
                'error': 'Error occurred'
            };
            
            document.getElementById('progress-stage').textContent = stageMap[status.stage] || status.stage;
            document.getElementById('progress-percent').textContent = Math.round(status.progress || 0) + '%';
            document.getElementById('progress-bar').style.width = (status.progress || 0) + '%';
        }

        // Update results
        if (status.results && Object.keys(status.results).length > 0) {
            document.getElementById('results-summary').style.display = 'flex';
            document.getElementById('hechter-count').textContent = status.results.hechter || 0;
            document.getElementById('boston-count').textContent = status.results.boston || 0;
            document.getElementById('combined-count').textContent = status.results.combined || 0;
        }

        // Update logs
        if (status.logs && status.logs.length > 0) {
            const logsContainer = document.getElementById('logs-container');
            logsContainer.innerHTML = status.logs.map(log => 
                `<div class="log-entry">${this.escapeHtml(log)}</div>`
            ).join('');
            logsContainer.scrollTop = logsContainer.scrollHeight;
        }

        // Refresh downloads when complete
        if (status.stage === 'complete') {
            this.loadDownloads();
        }
    }

    async loadDownloads() {
        try {
            const response = await fetch('/api/downloads');
            const downloads = await response.json();
            
            const container = document.getElementById('downloads-list');
            
            if (downloads.length === 0) {
                container.innerHTML = '<div class="text-muted">No files available yet.</div>';
                return;
            }

            container.innerHTML = downloads.map(file => `
                <div class="download-item d-flex justify-content-between align-items-center p-3 border rounded mb-2">
                    <div>
                        <h6 class="mb-1">
                            <i class="bi bi-file-earmark-spreadsheet text-success"></i>
                            ${this.escapeHtml(file.name)}
                        </h6>
                        <small class="text-muted">
                            ${this.formatFileSize(file.size)} • 
                            ${this.formatDate(file.modified)}
                        </small>
                    </div>
                    <a href="/download/${encodeURIComponent(file.name)}" 
                       class="btn btn-sm btn-outline-primary">
                        <i class="bi bi-download"></i> Download
                    </a>
                </div>
            `).join('');
        } catch (error) {
            console.error('Downloads load error:', error);
            document.getElementById('downloads-list').innerHTML = 
                '<div class="text-error-custom">Failed to load downloads.</div>';
        }
    }

    clearLogs() {
        document.getElementById('logs-container').innerHTML = '<div class="text-muted">Logs cleared.</div>';
    }

    switchMode(mode) {
        const urlBtn = document.getElementById('url-mode-btn');
        const searchBtn = document.getElementById('search-mode-btn');
        const urlPanel = document.getElementById('url-mode-panel');
        const searchPanel = document.getElementById('search-mode-panel');
        
        if (mode === 'url') {
            urlBtn.classList.add('active');
            searchBtn.classList.remove('active');
            urlPanel.style.display = 'block';
            searchPanel.style.display = 'none';
        } else {
            urlBtn.classList.remove('active');
            searchBtn.classList.add('active');
            urlPanel.style.display = 'none';
            searchPanel.style.display = 'block';
        }
    }

    async searchProduct() {
        const query = document.getElementById('search-query').value.trim();
        const store = document.getElementById('search-store').value;
        const searchType = document.getElementById('search-type').value;
        
        if (!query) {
            this.showError('Please enter a search query');
            return;
        }
        
        const btn = document.getElementById('scrape-single-btn');
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Searching...';
        
        try {
            const response = await fetch('/api/search-product', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    query: query,
                    store: store,
                    type: searchType  // Fix: send 'type' not 'search_type'
                })
            });
            
            const result = await response.json();
            
            // Debug: Log the actual response structure
            console.log("Search API response:", JSON.stringify(result));
            
            if (response.ok && result.success && result.data.products.length > 0) {
                // Show search results
                this.showSearchResults(result.data.products);
            } else {
                this.showError(result.error || 'No products found');
            }
        } catch (error) {
            this.showError('Search error: ' + error.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }

    showSearchResults(products) {
        let html = '<div class="alert alert-info"><h6><i class="bi bi-search"></i> Search Results</h6>';
        
        products.forEach((product, index) => {
            const sizesInfo = product.sizes && product.sizes.length > 0 
                ? `<br><small class="text-success"><strong>Sizes:</strong> ${product.sizes.join(', ')}</small>` 
                : '';
            
            html += `
                <div class="border-top pt-2 mt-2">
                    <div class="d-flex justify-content-between align-items-start">
                        <div>
                            <strong>${product.title}</strong><br>
                            <small class="text-muted">${product.vendor} ${product.sku ? `| SKU: ${product.sku}` : ''} | ${product.price}</small>
                            ${sizesInfo}
                        </div>
                        <button class="btn btn-sm btn-outline-primary" onclick="window.app.selectSearchResult('${product.url}', this)">
                            <i class="bi bi-download"></i> Get Images
                        </button>
                    </div>
                </div>
            `;
        });
        
        html += '</div>';
        
        // Show in results area
        const resultDiv = document.getElementById('single-result');
        const nameEl = document.getElementById('result-name');
        const detailsEl = document.getElementById('result-details');
        
        nameEl.textContent = `${products.length} Products Found`;
        detailsEl.innerHTML = html;
        resultDiv.style.display = 'block';
    }

    async selectSearchResult(url, button) {
        const btn = button;
        if (!btn || btn.disabled) return;
        // Directly scrape the product URL without switching modes
        try {
            const originalText = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Loading...';
            
            // Validate URL exists
            if (!url) {
                this.showError('Product URL not available');
                return;
            }
            
            console.log('DEBUG: Sending URL to scrape-single:', url);
            
            // Scrape the product directly (with timeout - supplier may be rate-limiting)
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 120000);
            let response;
            try {
                response = await fetch('/api/scrape-single', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ url: url }),
                    signal: controller.signal
                });
            } finally {
                clearTimeout(timeoutId);
            }
            
            const result = await response.json();
            
            if (response.ok && result.success) {
                // Display the scraped product data
                this.displaySingleResult(result.data);
            } else {
                this.showError((result.error || 'Failed to load product') + (result.retry_after ? ` — retry after ${result.retry_after}s` : ''));
            }
        } catch (error) {
            if (error.name === 'AbortError') {
                this.showError('Request timed out - the supplier is rate-limiting. Wait a minute and try again.');
            } else {
                this.showError('Error loading product: ' + error.message);
            }
        } finally {
            // Restore button
            btn.disabled = false;
            btn.innerHTML = '<i class="bi bi-download"></i> Get Images';
        }
    }

    async findVariants() {
        if (!this.currentProduct || !this.currentProduct.name) {
            this.showError('No product loaded');
            return;
        }
        
        const btn = document.getElementById('find-variants-btn');
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Finding...';
        
        try {
            const response = await fetch('/api/find-variants', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    product_name: this.currentProduct.name,
                    product_handle: this.currentProduct.handle,
                    product_type: this.currentProduct.category,
                    product_url: this.currentProduct.url,  // Send URL for Hechter HTML parsing
                    store: this.currentProduct.store
                })
            });
            
            const result = await response.json();
            
            // Debug: Log the actual response structure
            console.log("Variants API response:", JSON.stringify(result));
            
            if (response.ok && result.success) {
                this.showVariantsResults(result.data.siblings, result.data.method);
            } else {
                this.showError(result.error || 'No variants found');
            }
        } catch (error) {
            this.showError('Error finding variants: ' + error.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }

    async getSizes() {
        if (!this.currentProduct || !this.currentProduct.name) {
            this.showError('No product loaded');
            return;
        }
        
        if (Array.isArray(this.currentProduct.variants)) {
            this.showSizesResult({sizes: this.currentProduct.sizes || [], product_name: this.currentProduct.name, sku: this.currentProduct.sku, store: this.currentProduct.store});
            return;
        }
        const btn = document.getElementById('get-sizes-btn');
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Getting Sizes...';
        
        try {
            const response = await fetch('/api/product-sizes', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    url: this.currentProduct.url,
                    sku: this.currentProduct.sku,
                    product_name: this.currentProduct.name,
                    store: this.currentProduct.store
                })
            });
            
            const result = await response.json();
            
            // Debug: Log the actual response structure
            console.log("Sizes API response:", JSON.stringify(result));
            
            if (response.ok && result.success) {
                this.showSizesResult(result.data);
            } else {
                this.showError(result.error || 'No sizes found');
            }
        } catch (error) {
            this.showError('Error getting sizes: ' + error.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }

    showSizesResult(data) {
        const sizes = data.sizes || [];
        
        if (sizes.length === 0) {
            this.showError('No sizes found for this product');
            return;
        }
        
        let html = `<div class="alert alert-success">
            <h6><i class="bi bi-rulers"></i> Available Sizes for ${data.product_name}</h6>
            <div class="d-flex flex-wrap gap-2 mt-2">`;
        
        sizes.forEach(size => {
            html += `<span class="badge bg-primary fs-6">${size}</span>`;
        });
        
        html += `</div>
            <p class="mb-0 mt-2"><small class="text-muted">
                <strong>Store:</strong> ${data.store} | 
                <strong>SKU:</strong> ${data.sku || 'N/A'} | 
                <strong>${sizes.length} sizes found</strong>
            </small></p>
        </div>`;
        
        // Show in results area
        const resultDiv = document.getElementById('single-result');
        const nameEl = document.getElementById('result-name');
        const detailsEl = document.getElementById('result-details');
        
        nameEl.textContent = `Sizes for ${data.product_name}`;
        detailsEl.innerHTML = html;
        resultDiv.style.display = 'block';
    }

    showVariantsResults(siblings, method = 'unknown') {
        if (siblings.length === 0) {
            this.showError('No colour variants found');
            return;
        }
        
        let methodText = {
            'html_parsing': 'using HTML colour swatch parsing',
            'handle_pattern': 'using handle pattern matching', 
            'name_search': 'using name search'
        }[method] || 'using unknown method';
        
        let html = `<div class="alert alert-success">
            <h6><i class="bi bi-collection"></i> Found ${siblings.length} True Colour Variants (${methodText})</h6>`;
        
        siblings.forEach((variant, index) => {
            const colour = variant.colour ? `<span class="badge bg-info">${variant.colour}</span>` : '';
            html += `
                <div class="border-top pt-2 mt-2">
                    <div class="d-flex justify-content-between align-items-start">
                        <div>
                            <strong>${variant.title}</strong> ${colour}<br>
                            <small class="text-muted">${variant.vendor} • ${variant.price}</small>
                            ${variant.sku ? `<br><small class="text-muted">SKU: ${variant.sku}</small>` : ''}
                        </div>
                        <button class="btn btn-sm btn-outline-primary" onclick="window.app.selectSearchResult('${variant.url}', this)">
                            <i class="bi bi-download"></i> Get Images
                        </button>
                    </div>
                </div>
            `;
        });
        
        html += '</div>';
        
        // Show in results area
        const detailsEl = document.getElementById('result-details');
        detailsEl.innerHTML += html;
    }

    async scrapeSingleProduct() {
        // Check which mode is active
        const searchPanel = document.getElementById('search-mode-panel');
        if (searchPanel.style.display !== 'none') {
            // Search mode
            await this.searchProduct();
            return;
        }
        
        // URL mode (existing logic)
        let url = document.getElementById('product-url').value.trim();
        
        if (!url) {
            this.showError('Please enter a product URL');
            return;
        }
        
        // Validate URL (auto-add https:// if scheme missing, e.g. pasted bare domain)
        const supportedStores = ['hechter.com.au', 'bostonclothing.com.au'];
        let urlDomain;
        try {
            if (!/^https?:\/\//i.test(url)) {
                url = 'https://' + url;
                document.getElementById('product-url').value = url;
            }
            urlDomain = new URL(url).hostname;
        } catch (e) {
            this.showError('Invalid URL format');
            return;
        }
        
        if (!supportedStores.some(store => urlDomain.toLowerCase().replace(/^www\./, '') === store)) {
            this.showError(`Unsupported store. Only ${supportedStores.join(' and ')} are supported.`);
            return;
        }
        
        const btn = document.getElementById('scrape-single-btn');
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Scraping...';
        
        try {
            const response = await fetch('/api/scrape-single', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ url: url })
            });
            
            const result = await response.json();
            
            // Debug: Log the actual response structure
            console.log("API response:", JSON.stringify(result));
            
            if (response.ok && result.success) {
                // Fix: Access the nested data object
                this.displaySingleResult(result.data);
                // Show variants and sizes buttons if product was successfully scraped
                document.getElementById('find-variants-btn').style.display = 'block';
                document.getElementById('get-sizes-btn').style.display = 'block';
            } else {
                this.showError((result.error || 'Failed to scrape product') + (result.retry_after ? ` — retry after ${result.retry_after}s` : ''));
            }
        } catch (error) {
            this.showError('Network error: ' + error.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }

    loadExampleUrl() {
        const examples = [
            'https://hechter.com.au/products/lazio-charcoal-wool-blend-sports-jacket',
            'https://bostonclothing.com.au/products/green-bi-colour-tip-cotton-polo'
        ];
        const randomExample = examples[Math.floor(Math.random() * examples.length)];
        document.getElementById('product-url').value = randomExample;
    }

    displaySingleResult(product) {
        const resultDiv = document.getElementById('single-result');
        const nameEl = document.getElementById('result-name');
        const detailsEl = document.getElementById('result-details');
        const imageSection = document.getElementById('image-download-section');
        const resultImage = document.getElementById('result-image');
        const imageDownload = document.getElementById('result-image-download');
        
        nameEl.textContent = product.name || 'Unknown Product';
        
        let detailsHTML = '';
        if (product.price) detailsHTML += `<p><strong>Price:</strong> ${product.price}</p>`;
        if (product.brand) detailsHTML += `<p><strong>Brand:</strong> ${product.brand}</p>`;
        if (product.sku) detailsHTML += `<p><strong>SKU:</strong> ${product.sku}</p>`;
        if (product.category) detailsHTML += `<p><strong>Category:</strong> ${product.category}</p>`;
        
        // Display sizes if available
        if (product.sizes && product.sizes.length > 0) {
            detailsHTML += `<p><strong>Available Sizes:</strong> ${product.sizes.join(', ')}</p>`;
        }
        
        if (product.available !== undefined) {
            const available = product.available == null ? 'Unknown' : (product.available === true || product.available === 'true' ? 'Yes' : 'No');
            detailsHTML += `<p><strong>Available:</strong> ${available}</p>`;
        }
        if (product.total_stock !== undefined && product.total_stock !== null) {
            detailsHTML += `<p><strong>Stock:</strong> ${product.total_stock} units</p>`;
        }
        if (product.description) detailsHTML += `<p><strong>Description:</strong> ${product.description.substring(0, 200)}${product.description.length > 200 ? '...' : ''}</p>`;
        
        // Store product data for image download
        this.currentProduct = product;
        
        // Display main product image
        if (product.images && product.images.length > 0) {
            const firstImage = product.images[0].trim();
            resultImage.src = firstImage;
            resultImage.style.display = 'block';
            imageDownload.href = firstImage;
            imageDownload.style.display = 'inline-block';
            
            detailsHTML += `<p><strong>Images:</strong> ${product.images.length} found</p>`;
            detailsHTML += `<div class="d-flex gap-2 mt-2 flex-wrap">`;
            product.images.slice(0, 3).forEach((imgUrl, index) => {
                detailsHTML += `<img src="${imgUrl}" alt="Product ${index + 1}" style="width: 60px; height: 60px; object-fit: cover; border-radius: 4px; cursor: pointer;" onclick="window.app.downloadSingleImage('${imgUrl}')">`;
            });
            detailsHTML += `</div>`;
            
            // Show image download section
            imageSection.style.display = 'block';
        } else {
            // Hide image elements if no images
            resultImage.style.display = 'none';
            imageDownload.style.display = 'none';
            imageSection.style.display = 'none';
        }
        
        detailsEl.innerHTML = detailsHTML || '<p>No additional details found</p>';
        resultDiv.style.display = 'block';
    }

    downloadSingleImage(imageUrl) {
        const link = document.createElement('a');
        link.href = imageUrl;
        link.download = imageUrl.split('/').pop() || 'product-image.jpg';
        link.target = '_blank';
        link.click();
    }

    async downloadProductImages() {
        if (!this.currentProduct || !this.currentProduct.images || this.currentProduct.images.length === 0) {
            this.showError('No images to download');
            return;
        }
        
        const btn = document.getElementById('download-images-btn');
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="bi bi-hourglass-split"></i> Processing...';
        
        // Get simplified options
        const preset = document.getElementById('size-preset').value;
        const quality = parseInt(document.getElementById('quality-level').value) || 85;
        const enhance = document.getElementById('enhance-images').checked;
        const generateSizes = document.getElementById('generate-sizes').checked;
        
        // Show progress
        const progressDiv = document.getElementById('download-progress');
        const progressBar = progressDiv.querySelector('.progress-bar');
        progressDiv.style.display = 'block';
        
        try {
            const response = await fetch('/api/download-images', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    product_name: this.currentProduct.name,
                    image_urls: this.currentProduct.images,
                    preset: preset,
                    quality: quality,
                    generate_sizes: generateSizes,
                    enhance: enhance
                    // Removed format override - use preset defaults
                })
            });
            
            const result = await response.json();
            
            if (response.ok && result.success) {
                this.showDownloadResults(result);
            } else {
                this.showError(result.error || 'Failed to download images');
            }
        } catch (error) {
            this.showError('Download error: ' + error.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalText;
            progressDiv.style.display = 'none';
        }
    }

    async loadPresets() {
        try {
            const response = await fetch('/api/size-presets');
            const presets = await response.json();
            this.presets = presets;
            this.updatePresetInfo();
        } catch (error) {
            console.error('Failed to load presets:', error);
        }
    }

    updatePresetInfo() {
        const presetSelect = document.getElementById('size-preset');
        const presetInfo = document.getElementById('preset-info');
        const presetDescription = document.getElementById('preset-description');
        
        if (!this.presets || !presetSelect.value) {
            presetInfo.style.display = 'none';
            return;
        }
        
        const preset = this.presets[presetSelect.value];
        if (!preset) {
            presetInfo.style.display = 'none';
            return;
        }
        
        // Build detailed preset information with resolution emphasis
        let info = `<strong>${preset.name}</strong><br>`;
        info += `<span class="text-muted">${preset.description}</span><br><br>`;
        
        // Show primary resolution prominently
        if (preset.sizes && preset.sizes.length > 0) {
            const primarySize = preset.sizes[0];
            info += `<strong>Primary Resolution:</strong> ${primarySize.width}×${primarySize.height} (${primarySize.name})<br>`;
        }
        
        // Show aspect ratio if available
        if (preset.aspect_ratio) {
            info += `<strong>Aspect Ratio:</strong> ${preset.aspect_ratio}<br>`;
        }
        
        // Show DPI if available
        if (preset.dpi) {
            info += `<strong>DPI:</strong> ${preset.dpi}<br>`;
        }
        
        // Show format and quality
        info += `<strong>Format:</strong> ${preset.format.toUpperCase()}<br>`;
        info += `<strong>Default Quality:</strong> ${preset.quality}%<br>`;
        
        // Show all sizes with clear resolution display
        info += `<strong>All Sizes Included:</strong><br>`;
        preset.sizes.forEach((size, index) => {
            const ratio = (size.width / size.height).toFixed(2);
            info += `• ${size.name}: ${size.width}×${size.height} (${ratio}:1)<br>`;
        });
        
        // Add usage tips for popular presets
        if (presetSelect.value === 'ecommerce') {
            info += `<br><small class="text-info"><i class="bi bi-info-circle"></i> Perfect for WooCommerce, Shopify, and most e-commerce platforms</small>`;
        } else if (presetSelect.value === 'instagram_pack') {
            info += `<br><small class="text-info"><i class="bi bi-info-circle"></i> Covers all Instagram formats: posts, stories, reels, and profile</small>`;
        } else if (presetSelect.value === 'youtube_thumbnails') {
            info += `<br><small class="text-info"><i class="bi bi-info-circle"></i> Optimized for YouTube thumbnails and channel banners</small>`;
        } else if (presetSelect.value === 'print_ready') {
            info += `<br><small class="text-info"><i class="bi bi-info-circle"></i> 300 DPI high-resolution for professional printing</small>`;
        }
        
        presetDescription.innerHTML = info;
        presetInfo.style.display = 'block';
    }

    displaySingleResult(product) {
        const resultDiv = document.getElementById('single-result');
        const nameEl = document.getElementById('result-name');
        const detailsEl = document.getElementById('result-details');
        const imageSection = document.getElementById('image-download-section');
        const resultImage = document.getElementById('result-image');
        const imageDownload = document.getElementById('result-image-download');
        
        nameEl.textContent = product.name || 'Unknown Product';
        
        let detailsHTML = '';
        if (product.price) detailsHTML += `<p><strong>Price:</strong> ${product.price}</p>`;
        if (product.brand) detailsHTML += `<p><strong>Brand:</strong> ${product.brand}</p>`;
        if (product.sku) detailsHTML += `<p><strong>SKU:</strong> ${product.sku}</p>`;
        if (product.category) detailsHTML += `<p><strong>Category:</strong> ${product.category}</p>`;
        
        // Display sizes if available
        if (product.sizes && product.sizes.length > 0) {
            detailsHTML += `<p><strong>Available Sizes:</strong> ${product.sizes.join(', ')}</p>`;
        }
        
        if (product.available !== undefined) {
            const available = product.available == null ? 'Unknown' : (product.available === true || product.available === 'true' ? 'Yes' : 'No');
            detailsHTML += `<p><strong>Available:</strong> ${available}</p>`;
        }
        if (product.total_stock !== undefined && product.total_stock !== null) {
            detailsHTML += `<p><strong>Stock:</strong> ${product.total_stock} units</p>`;
        }
        if (product.description) detailsHTML += `<p><strong>Description:</strong> ${product.description.substring(0, 200)}${product.description.length > 200 ? '...' : ''}</p>`;
        
        // Store product data for image download
        this.currentProduct = product;
        
        // Display main product image
        if (product.images && product.images.length > 0) {
            const firstImage = product.images[0].trim();
            resultImage.src = firstImage;
            resultImage.style.display = 'block';
            imageDownload.href = firstImage;
            imageDownload.style.display = 'inline-block';
            
            detailsHTML += `<p><strong>Images:</strong> ${product.images.length} found</p>`;
            detailsHTML += `<div class="d-flex gap-2 mt-2 flex-wrap">`;
            product.images.slice(0, 3).forEach((imgUrl, index) => {
                detailsHTML += `<img src="${imgUrl}" alt="Product ${index + 1}" style="width: 60px; height: 60px; object-fit: cover; border-radius: 4px; cursor: pointer;" onclick="window.app.downloadSingleImage('${imgUrl}')">`;
            });
            detailsHTML += `</div>`;
            
            // Show image download section
            imageSection.style.display = 'block';
        } else {
            // Hide image elements if no images
            resultImage.style.display = 'none';
            imageDownload.style.display = 'none';
            imageSection.style.display = 'none';
        }
        
        detailsEl.innerHTML = detailsHTML || '<p>No additional details found</p>';
        resultDiv.style.display = 'block';
    }

    showDownloadResults(result) {
        const resultsDiv = document.getElementById('download-results');
        const results = result.data || result;
        const errors = results.errors || [];
        
        let html = `<div class="alert alert-success">
            <h6><i class="bi bi-check-circle"></i> Download Complete!</h6>
            <p class="mb-1"><strong>Original images:</strong> ${result.original_count ?? results.original?.length ?? 0}</p>
            <p class="mb-1"><strong>Resized versions:</strong> ${result.resized_count ?? 0}</p>`;
        
        // Show configuration used
        const configUsed = result.config_used || results.config;
        if (configUsed) {
            html += `<p class="mb-1"><strong>Format:</strong> ${configUsed.format?.toUpperCase()}</p>`;
            html += `<p class="mb-1"><strong>Quality:</strong> ${configUsed.quality}</p>`;
            html += `<p class="mb-1"><strong>Enhanced:</strong> ${configUsed.enhance ? 'Yes' : 'No'}</p>`;
        }
        
        if (errors.length > 0) {
            html += `<p class="mb-1"><strong>Errors:</strong> ${errors.length}</p>`;
            html += '<small class="text-muted">Check logs for details</small>';
        }
        
        html += `<p class="mb-0 mt-2"><small class="text-muted">Images saved to: output/images/</small></p></div>`;
        
        resultsDiv.innerHTML = html;
    }

    startPolling() {
        this.pollInterval = setInterval(() => this.pollStatus(), 2000);
        this.pollStatus(); // Initial poll
    }

    showError(message) {
        const alert = document.createElement('div');
        alert.className = 'alert alert-danger alert-dismissible fade show position-fixed top-0 start-50 translate-middle-x mt-3';
        alert.style.zIndex = '9999';
        alert.innerHTML = `
            <i class="bi bi-exclamation-triangle"></i> ${this.escapeHtml(message)}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        `;
        document.body.appendChild(alert);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            if (alert.parentNode) {
                alert.remove();
            }
        }, 5000);
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleString();
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // SEO Generator Function
    async generateSEO(productData) {
        try {
            // Validate productData exists
            if (!productData || !productData.name) {
                this.showError('No product data available for SEO generation');
                return;
            }
            
            // Map the currentProduct structure to what the SEO API expects
            const seoData = {
                name: productData.name || '',
                sku: productData.sku || '',
                description: productData.description || '',
                vendor: productData.brand || productData.vendor || '',
                product_type: productData.category || productData.product_type || '',
                tags: productData.features || []
            };
            
            console.log('Sending SEO data:', seoData);
            
            const res = await fetch('/api/generate-seo', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(seoData)
            });
            const seo = await res.json();

            document.getElementById('seo-title').textContent        = seo.seo_title;
            document.getElementById('seo-description').innerHTML    = seo.seo_description;
            document.getElementById('meta-title').textContent       = seo.meta_title;
            document.getElementById('meta-description').textContent = seo.meta_description;
            document.getElementById('seo-output-section').style.display = 'block';
        } catch (error) {
            console.error('SEO generation error:', error);
            this.showError('SEO generation error: ' + error.message);
        }
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.app = new ScraperApp();
});
