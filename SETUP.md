# Setup Instructions for Ceph Object Viewer

## Prerequisites Installation

Since npm is not currently installed on your system, you'll need to install Node.js first.

### Install Node.js on macOS

You have several options:

#### Option 1: Using Homebrew (Recommended)

```bash
# Install Homebrew if you don't have it
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Install Node.js
brew install node

# Verify installation
node --version
npm --version
```

#### Option 2: Using Official Installer

1. Download Node.js from: https://nodejs.org/
2. Choose the LTS (Long Term Support) version
3. Run the installer
4. Verify installation:
```bash
node --version
npm --version
```

#### Option 3: Using nvm (Node Version Manager)

```bash
# Install nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash

# Restart your terminal or run:
source ~/.bashrc  # or ~/.zshrc if using zsh

# Install Node.js
nvm install --lts
nvm use --lts

# Verify installation
node --version
npm --version
```

## Application Setup

Once Node.js and npm are installed:

### 1. Navigate to the project directory

```bash
cd /Users/gunakk/ceph-code/ceph-main-2/ceph/ceph-object-viewer
```

### 2. Install dependencies

```bash
npm install
```

This will install:
- express (web server)
- ssh2 (SSH client)
- cors (cross-origin resource sharing)
- nodemon (development auto-reload)

### 3. Configure SSH Access

Ensure you have SSH key-based authentication set up:

```bash
# Test SSH connection to your Ceph node
ssh root@<your-node-ip>

# If you need to set up SSH keys:
ssh-keygen -t rsa -b 4096 -C "your_email@example.com"
ssh-copy-id root@<your-node-ip>

# Add your key to SSH agent
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/id_rsa
```

### 4. Start the Application

```bash
# Production mode
npm start

# Development mode (with auto-reload)
npm run dev
```

### 5. Access the Application

Open your browser and navigate to:
```
http://localhost:3000
```

## Quick Start Commands

After Node.js is installed, run these commands in order:

```bash
# Navigate to project
cd /Users/gunakk/ceph-code/ceph-main-2/ceph/ceph-object-viewer

# Install dependencies
npm install

# Start the server
npm start
```

## Troubleshooting

### If npm install fails:

1. Check Node.js version: `node --version` (should be v14 or higher)
2. Clear npm cache: `npm cache clean --force`
3. Try again: `npm install`

### If SSH connection fails:

1. Verify VPN connection (if required)
2. Test manual SSH: `ssh root@<node-ip>`
3. Check SSH agent: `ssh-add -l`
4. Add key if needed: `ssh-add ~/.ssh/id_rsa`

### If port 3000 is in use:

Edit `src/server.js` and change the PORT variable:
```javascript
const PORT = 3001; // or any other available port
```

## Testing the Application

1. Enter a Ceph node IP address (e.g., 192.168.1.100)
2. Click "Fetch Objects"
3. The application will:
   - Connect via SSH
   - List objects from cephfs_metadata and cephfs_data pools
   - Display them in the UI
4. Click on any object to see its details:
   - Disk offsets and lengths
   - Disk path
   - DD commands
   - Option to read actual disk data

## Security Notes

- The application uses SSH key-based authentication
- No passwords are stored or transmitted
- Ensure your SSH keys are properly secured
- Run only on trusted networks
- The application requires sudo access on Ceph nodes

## Next Steps

After successful setup:

1. Test with a single node first
2. Verify you can see objects from both pools
3. Click on an object to view its details
4. Try reading disk data for an extent
5. Check error handling by entering an invalid IP

## Support

If you encounter issues:

1. Check the browser console for frontend errors (F12)
2. Check the terminal for backend errors
3. Verify SSH connectivity manually
4. Ensure Ceph commands work on the target node
5. Check that pools exist: `ceph osd pool ls`

## File Structure

```
ceph-object-viewer/
├── package.json          # Node.js dependencies
├── README.md            # Main documentation
├── SETUP.md            # This file
├── .gitignore          # Git ignore rules
├── src/
│   └── server.js       # Backend Express server
└── public/
    ├── index.html      # Frontend HTML
    ├── styles.css      # Ceph-themed CSS
    └── app.js          # Frontend JavaScript
```

## Environment Variables (Optional)

You can create a `.env` file for configuration:

```bash
PORT=3000
SSH_USERNAME=root
```

Then modify `src/server.js` to use these variables.