# SSH Authentication Troubleshooting Guide

## Error: "All configured authentication methods failed"

This error occurs when the application cannot authenticate with the Ceph node via SSH. Here's how to fix it:

## Quick Diagnosis

Run these commands to check your SSH setup:

```bash
# 1. Check if you can SSH manually
ssh root@<your-node-ip>

# 2. Check if SSH keys exist
ls -la ~/.ssh/

# 3. Check SSH agent
echo $SSH_AUTH_SOCK
ssh-add -l
```

## Solution Steps

### Step 1: Verify SSH Keys Exist

Check if you have SSH keys:

```bash
ls -la ~/.ssh/
```

You should see files like:
- `id_rsa` and `id_rsa.pub` (RSA key)
- `id_ed25519` and `id_ed25519.pub` (Ed25519 key)
- `id_ecdsa` and `id_ecdsa.pub` (ECDSA key)

If you don't have any keys, create them:

```bash
# Generate a new SSH key
ssh-keygen -t rsa -b 4096 -C "your_email@example.com"

# Press Enter to accept default location
# Press Enter twice for no passphrase (or set one if you prefer)
```

### Step 2: Copy SSH Key to Ceph Node

```bash
# Copy your public key to the Ceph node
ssh-copy-id root@<your-node-ip>

# You'll be prompted for the root password
# After this, you should be able to SSH without password
```

### Step 3: Test SSH Connection

```bash
# Test that you can SSH without password
ssh root@<your-node-ip>

# If successful, you should connect without being asked for a password
# Type 'exit' to disconnect
```

### Step 4: Check SSH Key Permissions

SSH keys must have correct permissions:

```bash
# Fix permissions if needed
chmod 700 ~/.ssh
chmod 600 ~/.ssh/id_rsa
chmod 644 ~/.ssh/id_rsa.pub
```

### Step 5: Start SSH Agent (if needed)

```bash
# Start SSH agent
eval "$(ssh-agent -s)"

# Add your key to the agent
ssh-add ~/.ssh/id_rsa

# Verify key is added
ssh-add -l
```

### Step 6: Restart the Application

After fixing SSH authentication:

```bash
# Stop the server (Ctrl+C if running)
# Start it again
cd ceph-object-viewer
npm start
```

## Alternative: Specify SSH Key in Config

If you have a specific SSH key for Ceph nodes, you can modify the server to use it:

1. Edit `src/server.js`
2. Find the `findSSHKey()` function
3. Add your specific key path at the beginning of the `keyPaths` array:

```javascript
const keyPaths = [
  '/path/to/your/specific/key',  // Add this line
  path.join(homeDir, '.ssh', 'id_rsa'),
  // ... rest of the paths
];
```

## Common Issues and Solutions

### Issue 1: "Permission denied (publickey)"

**Cause**: SSH key not authorized on the remote server

**Solution**:
```bash
ssh-copy-id root@<your-node-ip>
```

### Issue 2: "Connection refused"

**Cause**: SSH service not running or firewall blocking

**Solution**:
- Check if SSH service is running on the Ceph node
- Verify firewall rules allow SSH (port 22)
- Ensure you're connected to VPN if required

### Issue 3: "Host key verification failed"

**Cause**: Host key changed or not in known_hosts

**Solution**:
```bash
# Remove old host key
ssh-keygen -R <your-node-ip>

# Connect again (will add new host key)
ssh root@<your-node-ip>
```

### Issue 4: "No SSH key found and SSH agent not available"

**Cause**: No SSH keys in default locations and SSH agent not running

**Solution**:
```bash
# Generate SSH key
ssh-keygen -t rsa -b 4096

# Copy to Ceph node
ssh-copy-id root@<your-node-ip>
```

### Issue 5: Wrong Username

**Cause**: Trying to connect with 'root' but should use different user

**Solution**:
The application defaults to 'root' user. If your Ceph nodes use a different user:

1. Edit `src/server.js`
2. Change the default username in function calls:
```javascript
function executeSSHCommand(host, command, username = 'ceph') {
  // Change 'root' to your actual username
```

## Testing SSH Configuration

Create a test script to verify SSH works:

```bash
# Create test script
cat > test_ssh.sh << 'EOF'
#!/bin/bash
NODE_IP="$1"
if [ -z "$NODE_IP" ]; then
  echo "Usage: $0 <node-ip>"
  exit 1
fi

echo "Testing SSH connection to $NODE_IP..."
ssh -o BatchMode=yes -o ConnectTimeout=5 root@$NODE_IP "echo 'SSH connection successful!'"

if [ $? -eq 0 ]; then
  echo "✓ SSH authentication working!"
else
  echo "✗ SSH authentication failed!"
  echo "Please run: ssh-copy-id root@$NODE_IP"
fi
EOF

# Make it executable
chmod +x test_ssh.sh

# Run it
./test_ssh.sh <your-node-ip>
```

## Debugging the Application

To see detailed SSH connection logs:

1. Edit `src/server.js`
2. Add debug logging in the `executeSSHCommand` function:

```javascript
conn.on('ready', () => {
  console.log('✓ SSH connection established');
  // ... rest of code
});

conn.on('error', (err) => {
  console.error('✗ SSH connection error:', err.message);
  reject(err);
});
```

3. Restart the server and check the terminal output when you try to connect

## Still Having Issues?

If you're still experiencing problems:

1. **Check the server logs**: Look at the terminal where `npm start` is running
2. **Check browser console**: Press F12 in your browser and look for errors
3. **Verify network connectivity**: `ping <your-node-ip>`
4. **Check VPN**: Ensure you're connected to the VPN if required
5. **Try manual SSH**: If `ssh root@<node-ip>` doesn't work, the app won't work either

## Security Best Practices

1. **Use SSH keys, not passwords**: More secure and convenient
2. **Protect your private keys**: Never share your private key files
3. **Use passphrases**: Consider adding a passphrase to your SSH keys
4. **Limit key access**: Set proper file permissions (600 for private keys)
5. **Use SSH agent**: Avoid storing unencrypted keys in memory

## Contact Support

If none of these solutions work, gather this information:

```bash
# Run these commands and save the output
ssh -vvv root@<your-node-ip>  # Verbose SSH output
ls -la ~/.ssh/                # SSH directory contents
echo $SSH_AUTH_SOCK           # SSH agent socket
ssh-add -l                    # Listed keys in agent
```

Share this information with your system administrator or Ceph cluster support team.