#!/usr/bin/env node

/**
 * Quick SSH Connection Test Script
 * Tests if the SSH configuration works before running the full application
 */

const { Client } = require('ssh2');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Get node IP from command line argument
const nodeIp = process.argv[2];

if (!nodeIp) {
  console.error('Usage: node test-ssh.js <node-ip>');
  console.error('Example: node test-ssh.js 192.168.1.100');
  process.exit(1);
}

console.log('='.repeat(60));
console.log('SSH Connection Test');
console.log('='.repeat(60));
console.log(`Target: root@${nodeIp}`);
console.log('');

// Find SSH key
function findSSHKey() {
  const homeDir = os.homedir();
  const keyPaths = [
    path.join(homeDir, '.ssh', 'id_rsa'),
    path.join(homeDir, '.ssh', 'id_ed25519'),
    path.join(homeDir, '.ssh', 'id_ecdsa'),
    path.join(homeDir, '.ssh', 'id_dsa')
  ];

  console.log('Searching for SSH keys...');
  for (const keyPath of keyPaths) {
    try {
      if (fs.existsSync(keyPath)) {
        console.log(`✓ Found SSH key: ${keyPath}`);
        return fs.readFileSync(keyPath);
      } else {
        console.log(`  - Not found: ${keyPath}`);
      }
    } catch (err) {
      console.log(`  - Error reading ${keyPath}: ${err.message}`);
    }
  }
  
  return null;
}

// Test SSH connection
function testSSHConnection() {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    
    conn.on('ready', () => {
      console.log('');
      console.log('✓ SSH connection established successfully!');
      console.log('');
      console.log('Testing command execution...');
      
      conn.exec('echo "Hello from Ceph node" && hostname', (err, stream) => {
        if (err) {
          conn.end();
          return reject(err);
        }

        let output = '';
        stream.on('close', () => {
          conn.end();
          console.log('✓ Command executed successfully!');
          console.log('');
          console.log('Output:');
          console.log(output);
          console.log('');
          console.log('='.repeat(60));
          console.log('SUCCESS! SSH authentication is working correctly.');
          console.log('You can now run the application with: npm start');
          console.log('='.repeat(60));
          resolve();
        }).on('data', (data) => {
          output += data.toString();
        });
      });
    }).on('error', (err) => {
      console.error('');
      console.error('✗ SSH connection failed!');
      console.error('Error:', err.message);
      console.error('');
      console.error('Troubleshooting steps:');
      console.error('1. Verify you can SSH manually: ssh root@' + nodeIp);
      console.error('2. Check SSH keys: ls -la ~/.ssh/');
      console.error('3. Copy SSH key to node: ssh-copy-id root@' + nodeIp);
      console.error('4. See SSH_TROUBLESHOOTING.md for detailed help');
      console.error('');
      reject(err);
    });

    console.log('');
    const privateKey = findSSHKey();
    
    if (!privateKey) {
      console.error('');
      console.error('✗ No SSH key found!');
      console.error('');
      console.error('Please create an SSH key:');
      console.error('  ssh-keygen -t rsa -b 4096');
      console.error('');
      console.error('Then copy it to the Ceph node:');
      console.error('  ssh-copy-id root@' + nodeIp);
      console.error('');
      process.exit(1);
    }

    console.log('');
    console.log('Attempting SSH connection...');
    
    const connectionConfig = {
      host: nodeIp,
      port: 22,
      username: 'root',
      privateKey: privateKey,
      readyTimeout: 30000
    };

    conn.connect(connectionConfig);
  });
}

// Run the test
testSSHConnection()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    process.exit(1);
  });

// Made with Bob
