# Ceph Object Viewer

A web-based UI for viewing Ceph objects and their disk locations on a Ceph cluster.

## Features

- 🔍 List objects from `cephfs_metadata` and `cephfs_data` pools
- 📊 View object details including disk offsets and lengths (decimal and hexadecimal)
- 💾 Display disk paths and DD commands for reading object data
- 🎨 Beautiful Ceph-themed UI with gradient background
- ⚡ Real-time SSH connection to Ceph nodes
- 🔐 Secure SSH key-based authentication

## Prerequisites

Before running this application, ensure you have:

1. **Node.js** (v14 or higher) installed on your Mac
2. **SSH key-based authentication** set up for the Ceph cluster nodes
3. **VPN connection** to access the Ceph cluster (if required)
4. **Sudo privileges** on the Ceph nodes for running ceph-objectstore-tool commands

## SSH Setup

The application uses SSH key-based authentication. Make sure you can SSH into your Ceph nodes without a password:

```bash
# Test SSH connection
ssh root@<node-ip>

# If you need to set up SSH keys:
ssh-copy-id root@<node-ip>
```

## Installation

1. Navigate to the project directory:
```bash
cd ceph-object-viewer
```

2. Install dependencies:
```bash
npm install
```

## Running the Application

1. Start the server:
```bash
npm start
```

Or for development with auto-reload:
```bash
npm run dev
```

2. Open your browser and navigate to:
```
http://localhost:3000
```

## Usage

### Basic Workflow

1. **Enter Node IP**: Input the IP address of a Ceph cluster node in the first field
2. **Optional Object ID**: If you want to search for a specific object, enter its ID
3. **Click "Fetch Objects"**: The application will:
   - SSH into the node
   - List objects from `cephfs_metadata` and `cephfs_data` pools
   - Display them in separate sections

4. **Click on an Object**: View detailed information including:
   - Object ID and pool name
   - OSD ID where the object is stored
   - Disk extents (offset and length in both decimal and hexadecimal)
   - Disk path
   - DD command to read the data
   - Option to read and display the actual disk data

### What Happens Behind the Scenes

When you fetch objects, the backend:

1. **SSH Connection**: Establishes SSH connection to the specified node
2. **List Pools**: Runs `ceph osd pool ls` to verify pools
3. **List Objects**: Runs `rados -p <poolname> ls` for each pool
4. **Get OSD IDs**: Runs `ps -ef | grep ceph-osd` to find OSD processes
5. **Dump Object**: Runs `ceph-objectstore-tool --data-path /var/lib/ceph/osd/ceph-<id> <object-id> dump`
6. **Parse Extents**: Extracts offset and length information from the JSON output
7. **Display Results**: Shows all information in a user-friendly format

### Reading Disk Data

When you click "Read Disk Data" for an extent:

The application runs:
```bash
dd if=/var/lib/ceph/osd/ceph-<id>/block bs=1 skip=<offset> count=<length> | hexdump -C
```

This reads the actual data from the disk and displays it in hexdump format.

## API Endpoints

The backend provides the following REST API endpoints:

- `POST /api/list-pools` - List all pools on the node
- `POST /api/list-objects` - List objects in cephfs_metadata and cephfs_data pools
- `POST /api/get-osd-ids` - Get OSD IDs running on the node
- `POST /api/stop-osd` - Stop a specific OSD service
- `POST /api/get-object-details` - Get detailed information about an object
- `POST /api/read-disk-data` - Read data from disk using dd command

## Troubleshooting

### SSH Connection Issues

If you get SSH connection errors:

1. Verify you can SSH manually: `ssh root@<node-ip>`
2. Check if SSH agent is running: `echo $SSH_AUTH_SOCK`
3. Add your key to the agent: `ssh-add ~/.ssh/id_rsa`
4. Verify VPN connection if required

### Permission Issues

If you get permission errors when running commands:

1. Ensure the SSH user has sudo privileges
2. The application uses `sudo` for commands that require elevated privileges
3. Verify sudo is configured to not require a password for the SSH user

### Object Not Found

If objects are not found:

1. Verify the pools exist: `ceph osd pool ls`
2. Check if objects exist in the pool: `rados -p cephfs_metadata ls`
3. Ensure the OSD is running: `systemctl status ceph-osd@<id>`

### Port Already in Use

If port 3000 is already in use, you can change it in `src/server.js`:

```javascript
const PORT = 3000; // Change to another port
```

## Security Notes

- The application uses SSH key-based authentication (no passwords stored)
- All SSH connections are made from the server, not the browser
- Ensure your SSH keys are properly secured
- The application requires sudo access on Ceph nodes
- Consider running this application only on trusted networks

## Architecture

```
┌─────────────┐         ┌─────────────┐         ┌─────────────┐
│   Browser   │ ◄─────► │   Express   │ ◄─────► │  Ceph Node  │
│  (Frontend) │  HTTP   │   Server    │   SSH   │             │
└─────────────┘         └─────────────┘         └─────────────┘
```

- **Frontend**: HTML/CSS/JavaScript (Vanilla JS)
- **Backend**: Node.js with Express
- **Communication**: REST API (JSON)
- **SSH Library**: ssh2 (Node.js SSH client)

## Technologies Used

- **Backend**: Node.js, Express, ssh2
- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Styling**: Custom CSS with Ceph-themed gradient background
- **Icons**: Unicode emojis and SVG

## License

MIT

## Support

For issues or questions, please check the Ceph documentation or contact your cluster administrator.