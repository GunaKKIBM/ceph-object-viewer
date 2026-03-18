const API_BASE = 'http://localhost:3000/api';

let currentNodeIp = '';
let currentObjects = {};
let isProcessing = false;

// DOM Elements
const nodeIpInput = document.getElementById('nodeIp');
const objectIdInput = document.getElementById('objectId');
const fetchBtn = document.getElementById('fetchBtn');
const loading = document.getElementById('loading');
const error = document.getElementById('error');
const results = document.getElementById('results');
const metadataObjects = document.getElementById('metadataObjects');
const dataObjects = document.getElementById('dataObjects');
const metadataCount = document.getElementById('metadataCount');
const dataCount = document.getElementById('dataCount');
const objectDetails = document.getElementById('objectDetails');
const detailsContent = document.getElementById('detailsContent');
const closeDetails = document.getElementById('closeDetails');
const downloadOffsetBtn = document.getElementById('downloadOffsetBtn');
const progressModal = document.getElementById('progressModal');
const progressBar = document.getElementById('progressBar');
const progressText = document.getElementById('progressText');
const progressStats = document.getElementById('progressStats');
const progressStatus = document.getElementById('progressStatus');

// Event Listeners
fetchBtn.addEventListener('click', fetchObjects);
closeDetails.addEventListener('click', () => {
    objectDetails.classList.add('hidden');
});
downloadOffsetBtn.addEventListener('click', downloadOffsetData);

// Allow Enter key to trigger fetch
nodeIpInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') fetchObjects();
});
objectIdInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') fetchObjects();
});

// Main function to fetch objects
async function fetchObjects() {
    const nodeIp = nodeIpInput.value.trim();
    const objectId = objectIdInput.value.trim();

    if (!nodeIp) {
        showError('Please enter a node IP address');
        return;
    }

    currentNodeIp = nodeIp;
    showLoading(true);
    hideError();
    results.classList.add('hidden');

    try {
        const response = await fetch(`${API_BASE}/list-objects`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ nodeIp, objectId }),
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Failed to fetch objects');
        }

        currentObjects = data.objects;
        displayObjects(data.objects);
        showLoading(false);
        results.classList.remove('hidden');
    } catch (err) {
        showLoading(false);
        showError(`Error: ${err.message}`);
    }
}

// Display objects in the UI
function displayObjects(objects) {
    // Clear previous results
    metadataObjects.innerHTML = '';
    dataObjects.innerHTML = '';

    // Display metadata pool objects
    if (objects.cephfs_metadata) {
        if (objects.cephfs_metadata.error) {
            metadataObjects.innerHTML = `<div class="no-objects">Error: ${objects.cephfs_metadata.error}</div>`;
            metadataCount.textContent = '0 objects';
        } else if (objects.cephfs_metadata.length === 0) {
            metadataObjects.innerHTML = '<div class="no-objects">No objects found</div>';
            metadataCount.textContent = '0 objects';
        } else {
            metadataCount.textContent = `${objects.cephfs_metadata.length} objects`;
            objects.cephfs_metadata.forEach(obj => {
                const objElement = createObjectElement(obj, 'cephfs_metadata');
                metadataObjects.appendChild(objElement);
            });
        }
    }

    // Display data pool objects
    if (objects.cephfs_data) {
        if (objects.cephfs_data.error) {
            dataObjects.innerHTML = `<div class="no-objects">Error: ${objects.cephfs_data.error}</div>`;
            dataCount.textContent = '0 objects';
        } else if (objects.cephfs_data.length === 0) {
            dataObjects.innerHTML = '<div class="no-objects">No objects found</div>';
            dataCount.textContent = '0 objects';
        } else {
            dataCount.textContent = `${objects.cephfs_data.length} objects`;
            objects.cephfs_data.forEach(obj => {
                const objElement = createObjectElement(obj, 'cephfs_data');
                dataObjects.appendChild(objElement);
            });
        }
    }
}

// Create object element
function createObjectElement(objectId, pool) {
    const div = document.createElement('div');
    div.className = 'object-item';
    div.textContent = objectId;
    div.onclick = () => fetchObjectDetails(objectId, pool);
    return div;
}

// Fetch object details
async function fetchObjectDetails(objectId, pool) {
    showLoading(true);
    hideError();

    try {
        const response = await fetch(`${API_BASE}/get-object-details`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                nodeIp: currentNodeIp,
                objectId,
                pool,
            }),
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Failed to fetch object details');
        }

        displayObjectDetails(data);
        showLoading(false);
        objectDetails.classList.remove('hidden');
    } catch (err) {
        showLoading(false);
        showError(`Error fetching object details: ${err.message}`);
    }
}

// Display object details
function displayObjectDetails(data) {
    let html = `
        <div class="detail-item">
            <div class="detail-label">Object ID</div>
            <div class="detail-value">${data.objectId}</div>
        </div>
        <div class="detail-item">
            <div class="detail-label">Pool</div>
            <div class="detail-value">${data.pool}</div>
        </div>
        <div class="detail-item">
            <div class="detail-label">OSD ID</div>
            <div class="detail-value">${data.osdId}</div>
        </div>
    `;

    if (data.error) {
        html += `
            <div class="detail-item" style="border-left-color: #dc3545;">
                <div class="detail-label" style="color: #dc3545;">Error</div>
                <div class="detail-value">${data.error}</div>
            </div>
        `;
    }

    if (data.extents && data.extents.length > 0) {
        html += '<h3 style="color: #ef5c55; margin: 25px 0 15px 0; font-size: 1.3em;">Disk Extents</h3>';
        
        data.extents.forEach((extent, index) => {
            html += `
                <div class="extent-card">
                    <div class="extent-header">Extent ${index + 1}</div>
                    <div class="extent-info">
                        <div class="info-box">
                            <div class="info-label">Offset (Decimal)</div>
                            <div class="info-value">${extent.offset_decimal}</div>
                        </div>
                        <div class="info-box">
                            <div class="info-label">Offset (Hexadecimal)</div>
                            <div class="info-value">${extent.offset_hex}</div>
                        </div>
                        <div class="info-box">
                            <div class="info-label">Length (Decimal)</div>
                            <div class="info-value">${extent.length_decimal}</div>
                        </div>
                        <div class="info-box">
                            <div class="info-label">Length (Hexadecimal)</div>
                            <div class="info-value">${extent.length_hex}</div>
                        </div>
                    </div>
                    <div class="info-box" style="margin-bottom: 15px;">
                        <div class="info-label">Disk Path</div>
                        <div class="info-value">${extent.disk_path}</div>
                    </div>
                    <div class="command-box">
                        <div class="command-label">DD Command to Read Data:</div>
                        <div class="command-text">${extent.dd_command}</div>
                    </div>
                    <button class="btn-primary" style="margin-top: 15px;" onclick="readDiskData(${data.osdId}, ${extent.offset_decimal}, ${extent.length_decimal})">
                        Read Disk Data
                    </button>
                    <div id="diskData-${index}" style="margin-top: 15px;"></div>
                </div>
            `;
        });
    } else {
        html += `
            <div class="detail-item" style="border-left-color: #ffa500;">
                <div class="detail-label" style="color: #ffa500;">Note</div>
                <div class="detail-value">No extents found for this object</div>
            </div>
        `;
    }

    if (data.raw_output) {
        html += `
            <details style="margin-top: 25px;">
                <summary style="color: #ef5c55; cursor: pointer; font-weight: 600; margin-bottom: 10px;">
                    Raw Output (Click to expand)
                </summary>
                <div class="command-box">
                    <pre style="color: #e0e0e0; white-space: pre-wrap; word-wrap: break-word; font-size: 0.85em;">${escapeHtml(data.raw_output)}</pre>
                </div>
            </details>
        `;
    }

    detailsContent.innerHTML = html;
}

// Read disk data
async function readDiskData(osdId, offset, length) {
    const index = Array.from(document.querySelectorAll('.extent-card')).findIndex(card => 
        card.querySelector('.command-text').textContent.includes(`skip=${offset}`)
    );
    
    const diskDataDiv = document.getElementById(`diskData-${index}`);
    diskDataDiv.innerHTML = '<div class="loading"><div class="spinner"></div><p>Reading disk data...</p></div>';

    try {
        const response = await fetch(`${API_BASE}/read-disk-data`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                nodeIp: currentNodeIp,
                osdId,
                offset,
                length,
            }),
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || 'Failed to read disk data');
        }

        diskDataDiv.innerHTML = `
            <div class="command-box">
                <div class="command-label">Hexdump Output:</div>
                <pre style="color: #4caf50; white-space: pre-wrap; word-wrap: break-word; font-size: 0.85em; margin-top: 10px;">${escapeHtml(data.data)}</pre>
            </div>
        `;
    } catch (err) {
        diskDataDiv.innerHTML = `
            <div class="error-message" style="margin: 0;">
                Error reading disk data: ${err.message}
            </div>
        `;
    }
}

// Utility functions
function showLoading(show) {
    if (show) {
        loading.classList.remove('hidden');
        fetchBtn.disabled = true;
    } else {
        loading.classList.add('hidden');
        fetchBtn.disabled = false;
    }
}

function showError(message) {
    error.textContent = message;
    error.classList.remove('hidden');
}

function hideError() {
    error.classList.add('hidden');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Make readDiskData available globally
window.readDiskData = readDiskData;

// Made with Bob

// Download offset data functionality
async function downloadOffsetData() {
    if (isProcessing) {
        showError('Already processing. Please wait...');
        return;
    }

    if (!currentNodeIp) {
        showError('Please fetch objects first');
        return;
    }

    isProcessing = true;
    
    // Show progress modal
    progressModal.classList.remove('hidden');
    progressBar.style.width = '0%';
    progressText.textContent = 'Initializing...';
    progressStats.textContent = '0 / 0 objects processed';
    progressStatus.textContent = '';
    
    // Disable all object buttons and download button
    disableObjectButtons(true);
    downloadOffsetBtn.disabled = true;

    try {
        const response = await fetch(`${API_BASE}/download-offset-data`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ nodeIp: currentNodeIp }),
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to generate offset data');
        }

        // Get the filename from response headers
        const contentDisposition = response.headers.get('Content-Disposition');
        let filename = 'ceph-offset-data.csv';
        if (contentDisposition) {
            const filenameMatch = contentDisposition.match(/filename="?(.+)"?/);
            if (filenameMatch) {
                filename = filenameMatch[1];
            }
        }

        // Download the CSV file
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);

        // Update progress to complete
        progressBar.style.width = '100%';
        progressText.textContent = 'Complete!';
        progressText.classList.add('progress-complete');
        progressStatus.textContent = 'CSV file downloaded successfully';
        progressStatus.classList.add('progress-complete');

        // Close modal after 2 seconds
        setTimeout(() => {
            progressModal.classList.add('hidden');
            progressText.classList.remove('progress-complete');
            progressStatus.classList.remove('progress-complete');
        }, 2000);

    } catch (err) {
        progressModal.classList.add('hidden');
        showError(`Error downloading offset data: ${err.message}`);
    } finally {
        isProcessing = false;
        disableObjectButtons(false);
        downloadOffsetBtn.disabled = false;
    }
}

// Function to disable/enable object buttons
function disableObjectButtons(disable) {
    const objectButtons = document.querySelectorAll('.object-item');
    objectButtons.forEach(btn => {
        if (disable) {
            btn.style.pointerEvents = 'none';
            btn.style.opacity = '0.5';
        } else {
            btn.style.pointerEvents = 'auto';
            btn.style.opacity = '1';
        }
    });
}
