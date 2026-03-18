const express = require('express');
const { Client } = require('ssh2');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Helper function to find SSH private key
function findSSHKey() {
  const homeDir = os.homedir();
  const keyPaths = [
    path.join(homeDir, '.ssh', 'id_rsa'),
    path.join(homeDir, '.ssh', 'id_ed25519'),
    path.join(homeDir, '.ssh', 'id_ecdsa'),
    path.join(homeDir, '.ssh', 'id_dsa')
  ];

  for (const keyPath of keyPaths) {
    try {
      if (fs.existsSync(keyPath)) {
        console.log(`Found SSH key at: ${keyPath}`);
        return fs.readFileSync(keyPath);
      }
    } catch (err) {
      console.error(`Error reading key ${keyPath}:`, err.message);
    }
  }
  
  return null;
}

// Helper function to execute SSH command
function executeSSHCommand(host, command, username = 'root') {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let output = '';
    let errorOutput = '';

    conn.on('ready', () => {
      conn.exec(command, (err, stream) => {
        if (err) {
          conn.end();
          return reject(err);
        }

        stream.on('close', (code, signal) => {
          conn.end();
          if (code !== 0 && errorOutput) {
            reject(new Error(errorOutput || `Command exited with code ${code}`));
          } else {
            resolve(output);
          }
        }).on('data', (data) => {
          output += data.toString();
        }).stderr.on('data', (data) => {
          errorOutput += data.toString();
        });
      });
    }).on('error', (err) => {
      reject(err);
    });

    // Build connection configuration
    const connectionConfig = {
      host: host,
      port: 22,
      username: username,
      readyTimeout: 30000,
      keepaliveInterval: 10000
    };

    // Try to find and use SSH private key
    const privateKey = findSSHKey();
    if (privateKey) {
      connectionConfig.privateKey = privateKey;
      console.log(`Connecting to ${host} with SSH key authentication`);
    } else {
      // Fall back to SSH agent if available
      if (process.env.SSH_AUTH_SOCK) {
        connectionConfig.agent = process.env.SSH_AUTH_SOCK;
        connectionConfig.agentForward = true;
        console.log(`Connecting to ${host} with SSH agent`);
      } else {
        return reject(new Error('No SSH key found and SSH agent not available. Please ensure SSH keys are set up in ~/.ssh/'));
      }
    }

    conn.connect(connectionConfig);
  });
}

// API endpoint to list pools
app.post('/api/list-pools', async (req, res) => {
  try {
    const { nodeIp } = req.body;
    
    if (!nodeIp) {
      return res.status(400).json({ error: 'Node IP is required' });
    }

    const output = await executeSSHCommand(nodeIp, 'ceph osd pool ls');
    const pools = output.trim().split('\n').filter(p => p);
    
    res.json({ pools });
  } catch (error) {
    console.error('Error listing pools:', error);
    res.status(500).json({ error: error.message });
  }
});

// API endpoint to list objects in pools
app.post('/api/list-objects', async (req, res) => {
  try {
    const { nodeIp, objectId } = req.body;
    
    if (!nodeIp) {
      return res.status(400).json({ error: 'Node IP is required' });
    }

    const pools = ['cephfs_metadata', 'cephfs_data'];
    const result = {};

    for (const pool of pools) {
      try {
        const command = objectId 
          ? `rados -p ${pool} ls | grep "${objectId}"`
          : `rados -p ${pool} ls`;
        
        const output = await executeSSHCommand(nodeIp, command);
        result[pool] = output.trim().split('\n').filter(o => o);
      } catch (error) {
        result[pool] = { error: error.message };
      }
    }

    res.json({ objects: result });
  } catch (error) {
    console.error('Error listing objects:', error);
    res.status(500).json({ error: error.message });
  }
});

// API endpoint to get OSD IDs
app.post('/api/get-osd-ids', async (req, res) => {
  try {
    const { nodeIp } = req.body;
    
    if (!nodeIp) {
      return res.status(400).json({ error: 'Node IP is required' });
    }

    const output = await executeSSHCommand(nodeIp, 'ps -ef | grep ceph-osd | grep -v grep');
    const lines = output.trim().split('\n');
    const osdIds = [];

    for (const line of lines) {
      const match = line.match(/--id\s+(\d+)/);
      if (match) {
        osdIds.push(parseInt(match[1]));
      }
    }

    res.json({ osdIds });
  } catch (error) {
    console.error('Error getting OSD IDs:', error);
    res.status(500).json({ error: error.message });
  }
});

// API endpoint to stop OSD
app.post('/api/stop-osd', async (req, res) => {
  try {
    const { nodeIp, osdId } = req.body;
    
    if (!nodeIp || osdId === undefined) {
      return res.status(400).json({ error: 'Node IP and OSD ID are required' });
    }

    const command = `sudo systemctl stop ceph-osd@${osdId}.service`;
    await executeSSHCommand(nodeIp, command);

    res.json({ success: true, message: `OSD ${osdId} stopped successfully` });
  } catch (error) {
    console.error('Error stopping OSD:', error);
    res.status(500).json({ error: error.message });
  }
});

// API endpoint to get object details
app.post('/api/get-object-details', async (req, res) => {
  try {
    const { nodeIp, objectId, pool } = req.body;
    
    if (!nodeIp || !objectId || !pool) {
      return res.status(400).json({ error: 'Node IP, object ID, and pool are required' });
    }

    // Get OSD IDs - check which OSDs exist on this node
    let osdIds = [];
    
    try {
      // Check for OSD directories
      const lsOutput = await executeSSHCommand(nodeIp, 'ls -d /var/lib/ceph/osd/ceph-* 2>/dev/null | grep -o "ceph-[0-9]*" | cut -d- -f2');
      const lines = lsOutput.trim().split('\n').filter(l => l);
      
      for (const line of lines) {
        const id = parseInt(line.trim());
        if (!isNaN(id)) {
          osdIds.push(id);
        }
      }
    } catch (err) {
      console.error('Error finding OSDs:', err.message);
    }

    if (osdIds.length === 0) {
      return res.status(404).json({
        error: 'No OSD found on this node. Please verify this is an OSD node.'
      });
    }

    console.log(`Found OSDs on node: ${osdIds.join(', ')}`);

    // Try each OSD to find the object
    let objectDetails = null;
    let foundOsdId = null;
    let wasOsdRunning = false;

    for (const osdId of osdIds) {
      try {
        console.log(`Checking OSD ${osdId} for object ${objectId}...`);
        
        // Check if OSD is running
        try {
          await executeSSHCommand(nodeIp, `systemctl is-active ceph-osd@${osdId}.service`);
          wasOsdRunning = true;
          console.log(`OSD ${osdId} is running, stopping it...`);
          
          // Stop the OSD
          await executeSSHCommand(nodeIp, `sudo systemctl stop ceph-osd@${osdId}.service`);
          console.log(`OSD ${osdId} stopped`);
          
          // Wait a moment for OSD to fully stop
          await new Promise(resolve => setTimeout(resolve, 1000));
        } catch (err) {
          // OSD is not running, which is fine
          wasOsdRunning = false;
          console.log(`OSD ${osdId} is not running`);
        }

        // Now run ceph-objectstore-tool
        const command = `sudo ceph-objectstore-tool --data-path /var/lib/ceph/osd/ceph-${osdId} '${objectId}' dump 2>&1`;
        console.log(`Running: ${command}`);
        const output = await executeSSHCommand(nodeIp, command);
        
        // Restart OSD if it was running
        if (wasOsdRunning) {
          console.log(`Restarting OSD ${osdId}...`);
          await executeSSHCommand(nodeIp, `sudo systemctl start ceph-osd@${osdId}.service`);
          console.log(`OSD ${osdId} restarted`);
        }
        
        if (!output.includes('error') && !output.includes('not found') && output.includes('{')) {
          objectDetails = output;
          foundOsdId = osdId;
          console.log(`Object found in OSD ${osdId}`);
          break;
        } else {
          console.log(`Object not found in OSD ${osdId}`);
        }
      } catch (error) {
        console.error(`Error checking OSD ${osdId}:`, error.message);
        
        // Make sure to restart OSD if it was running
        if (wasOsdRunning) {
          try {
            await executeSSHCommand(nodeIp, `sudo systemctl start ceph-osd@${osdId}.service`);
            console.log(`OSD ${osdId} restarted after error`);
          } catch (restartErr) {
            console.error(`Failed to restart OSD ${osdId}:`, restartErr.message);
          }
        }
        
        // Continue to next OSD
        continue;
      }
    }

    if (!objectDetails) {
      return res.status(404).json({ error: 'Object not found in any OSD on this node' });
    }

    // Parse the JSON output to extract extents
    try {
      const jsonMatch = objectDetails.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const jsonData = JSON.parse(jsonMatch[0]);
        const extents = [];

        if (jsonData.extents) {
          for (const extent of jsonData.extents) {
            if (extent.blob && extent.blob.extents) {
              for (const blobExtent of extent.blob.extents) {
                extents.push({
                  offset_decimal: blobExtent.offset,
                  offset_hex: '0x' + blobExtent.offset.toString(16),
                  length_decimal: blobExtent.length,
                  length_hex: '0x' + blobExtent.length.toString(16),
                  disk_path: `/var/lib/ceph/osd/ceph-${foundOsdId}/block`,
                  dd_command: `dd if=/var/lib/ceph/osd/ceph-${foundOsdId}/block bs=1 skip=${blobExtent.offset} count=${blobExtent.length} | hexdump -C`
                });
              }
            }
          }
        }

        res.json({
          osdId: foundOsdId,
          objectId: objectId,
          pool: pool,
          extents: extents,
          raw_output: objectDetails
        });
      } else {
        res.json({
          osdId: foundOsdId,
          objectId: objectId,
          pool: pool,
          extents: [],
          raw_output: objectDetails,
          error: 'Could not parse JSON from output'
        });
      }
    } catch (parseError) {
      res.json({
        osdId: foundOsdId,
        objectId: objectId,
        pool: pool,
        extents: [],
        raw_output: objectDetails,
        error: 'Error parsing object details: ' + parseError.message
      });
    }
  } catch (error) {
    console.error('Error getting object details:', error);
    res.status(500).json({ error: error.message });
  }
});

// API endpoint to read data from disk
app.post('/api/read-disk-data', async (req, res) => {
  try {
    const { nodeIp, osdId, offset, length } = req.body;
    
    if (!nodeIp || osdId === undefined || offset === undefined || length === undefined) {
      return res.status(400).json({ error: 'Node IP, OSD ID, offset, and length are required' });
    }

    let wasOsdRunning = false;

    try {
      // Check if OSD is running
      try {
        await executeSSHCommand(nodeIp, `systemctl is-active ceph-osd@${osdId}.service`);
        wasOsdRunning = true;
        console.log(`OSD ${osdId} is running, stopping it for disk read...`);
        
        // Stop the OSD
        await executeSSHCommand(nodeIp, `sudo systemctl stop ceph-osd@${osdId}.service`);
        console.log(`OSD ${osdId} stopped`);
        
        // Wait a moment for OSD to fully stop
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (err) {
        // OSD is not running, which is fine
        wasOsdRunning = false;
        console.log(`OSD ${osdId} is not running`);
      }

      // Read the disk data
      const command = `sudo dd if=/var/lib/ceph/osd/ceph-${osdId}/block bs=1 skip=${offset} count=${length} 2>/dev/null | hexdump -C`;
      console.log(`Reading disk data: ${command}`);
      const output = await executeSSHCommand(nodeIp, command);

      // Restart OSD if it was running
      if (wasOsdRunning) {
        console.log(`Restarting OSD ${osdId}...`);
        await executeSSHCommand(nodeIp, `sudo systemctl start ceph-osd@${osdId}.service`);
        console.log(`OSD ${osdId} restarted`);
      }

      res.json({ data: output });
    } catch (error) {
      // Make sure to restart OSD if it was running
      if (wasOsdRunning) {
        try {
          await executeSSHCommand(nodeIp, `sudo systemctl start ceph-osd@${osdId}.service`);
          console.log(`OSD ${osdId} restarted after error`);
        } catch (restartErr) {
          console.error(`Failed to restart OSD ${osdId}:`, restartErr.message);
        }
      }
      throw error;
    }
  } catch (error) {
    console.error('Error reading disk data:', error);
    res.status(500).json({ error: error.message });
  }
});
// API endpoint to download offset data as CSV
app.post('/api/download-offset-data', async (req, res) => {
  try {
    const { nodeIp } = req.body;
    
    if (!nodeIp) {
      return res.status(400).json({ error: 'Node IP is required' });
    }

    console.log(`Starting offset data collection for node ${nodeIp}`);

    // Step 1: Get first 10 objects from cephfs_metadata pool only
    let allObjects = [];

    try {
      const output = await executeSSHCommand(nodeIp, `rados -p cephfs_metadata ls | head -10`);
      const objects = output.trim().split('\n').filter(o => o);
      allObjects = objects.map(obj => ({ id: obj, pool: 'cephfs_metadata' }));
      console.log(`Found ${objects.length} objects in cephfs_metadata (limited to first 10)`);
    } catch (error) {
      console.error(`Error listing objects in cephfs_metadata:`, error.message);
      return res.status(500).json({ error: 'Failed to list objects: ' + error.message });
    }

    if (allObjects.length === 0) {
      return res.status(404).json({ error: 'No objects found in cephfs_metadata pool' });
    }

    console.log(`Total objects to process: ${allObjects.length}`);

    // Step 2: Find OSDs on the node
    let osdIds = [];
    try {
      const lsOutput = await executeSSHCommand(nodeIp, 'ls -d /var/lib/ceph/osd/ceph-* 2>/dev/null | grep -o "ceph-[0-9]*" | cut -d- -f2');
      const lines = lsOutput.trim().split('\n').filter(l => l);
      
      for (const line of lines) {
        const id = parseInt(line.trim());
        if (!isNaN(id)) {
          osdIds.push(id);
        }
      }
    } catch (err) {
      return res.status(500).json({ error: 'Failed to find OSDs on node: ' + err.message });
    }

    if (osdIds.length === 0) {
      return res.status(404).json({ error: 'No OSD found on this node' });
    }

    console.log(`Found OSDs: ${osdIds.join(', ')}`);

    // Step 3: Stop all OSDs
    const stoppedOsds = [];
    for (const osdId of osdIds) {
      try {
        await executeSSHCommand(nodeIp, `systemctl is-active ceph-osd@${osdId}.service`);
        // OSD is running, stop it
        await executeSSHCommand(nodeIp, `sudo systemctl stop ceph-osd@${osdId}.service`);
        stoppedOsds.push(osdId);
        console.log(`Stopped OSD ${osdId}`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (err) {
        // OSD not running, that's fine
        console.log(`OSD ${osdId} is not running`);
      }
    }

    // Step 4: Process each object and build CSV data
    const csvData = [];
    let processedCount = 0;

    try {
      for (const objInfo of allObjects) {
        try {
          console.log(`Processing object ${processedCount + 1}/${allObjects.length}: ${objInfo.id}`);
          
          // Try each OSD to find the object
          let objectDetails = null;
          let foundOsdId = null;

          for (const osdId of osdIds) {
            try {
              const command = `sudo ceph-objectstore-tool --data-path /var/lib/ceph/osd/ceph-${osdId} '${objInfo.id}' dump 2>&1`;
              const output = await executeSSHCommand(nodeIp, command);
              
              if (!output.includes('error') && !output.includes('not found') && output.includes('{')) {
                objectDetails = output;
                foundOsdId = osdId;
                break;
              }
            } catch (error) {
              continue;
            }
          }

          if (objectDetails && foundOsdId !== null) {
            // Parse the JSON output
            try {
              const jsonMatch = objectDetails.match(/\{[\s\S]*\}/);
              if (jsonMatch) {
                const jsonData = JSON.parse(jsonMatch[0]);
                
                // Extract extents from onode
                if (jsonData.onode && jsonData.onode.extents) {
                  const extents = jsonData.onode.extents;
                  
                  // Add object data to CSV
                  csvData.push({
                    objectId: objInfo.id,
                    pool: objInfo.pool,
                    osdId: foundOsdId,
                    extents: extents
                  });
                }
              }
            } catch (parseError) {
              console.error(`Error parsing object ${objInfo.id}:`, parseError.message);
            }
          }

          processedCount++;
        } catch (error) {
          console.error(`Error processing object ${objInfo.id}:`, error.message);
          processedCount++;
        }
      }
    } finally {
      // Step 5: Restart all stopped OSDs
      for (const osdId of stoppedOsds) {
        try {
          await executeSSHCommand(nodeIp, `sudo systemctl start ceph-osd@${osdId}.service`);
          console.log(`Restarted OSD ${osdId}`);
        } catch (err) {
          console.error(`Failed to restart OSD ${osdId}:`, err.message);
        }
      }
    }

    console.log(`Processed ${processedCount} objects, found data for ${csvData.length} objects`);

    // Step 6: Generate CSV content
    let csvContent = '';
    
    for (let i = 0; i < csvData.length; i++) {
      const obj = csvData[i];
      
      // Add 2 empty rows between objects (except for first object)
      if (i > 0) {
        csvContent += '\n\n';
      }
      
      // Row 1: Object ID (centered across all columns)
      const maxLogicalExtents = Math.max(...obj.extents.map(e => 1));
      csvContent += `"${obj.objectId}"\n`;
      
      // Row 2: Logical offsets and lengths (headers)
      const logicalHeaders = obj.extents.map(extent => {
        const logicalOffset = extent.logical_offset || 0;
        const length = extent.length || 0;
        return `0x${logicalOffset.toString(16)}~${length.toString(16)}`;
      });
      csvContent += logicalHeaders.join(',') + '\n';
      
      // Find max number of physical extents in any logical extent
      let maxPhysicalExtents = 0;
      for (const extent of obj.extents) {
        if (extent.blob && extent.blob.extents) {
          maxPhysicalExtents = Math.max(maxPhysicalExtents, extent.blob.extents.length);
        }
      }
      
      // Rows 3+: Physical offsets and lengths
      for (let row = 0; row < maxPhysicalExtents; row++) {
        const rowData = [];
        
        for (const extent of obj.extents) {
          if (extent.blob && extent.blob.extents && extent.blob.extents[row]) {
            const physicalExtent = extent.blob.extents[row];
            const offset = physicalExtent.offset || 0;
            const length = physicalExtent.length || 0;
            rowData.push(`0x${offset.toString(16)}~${length.toString(16)}`);
          } else {
            rowData.push('');
          }
        }
        
        csvContent += rowData.join(',') + '\n';
      }
    }

    // Step 7: Send CSV file
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
    const filename = `ceph-offset-data-${nodeIp}-${timestamp}.csv`;
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvContent);

    console.log(`CSV file generated and sent: ${filename}`);

  } catch (error) {
    console.error('Error generating offset data:', error);
    res.status(500).json({ error: error.message });
  }
});


app.listen(PORT, () => {
  console.log(`Ceph Object Viewer server running on http://localhost:${PORT}`);
  console.log(`Make sure you have SSH key-based authentication set up for the target nodes`);
});

// Made with Bob
