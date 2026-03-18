# Download Offset Data Feature

## Overview

The "Download Offset Data" feature allows you to export all object offset information from a Ceph cluster node into a CSV file. This is useful for analyzing object storage layout and disk allocation patterns.

## How It Works

### User Interface

1. **Fetch Objects First**: Before downloading offset data, you must first fetch objects by entering a node IP and clicking "Fetch Objects"

2. **Download Button**: Once objects are displayed, a green "📥 Download Offset Data" button appears in the results header

3. **Progress Modal**: When clicked, a modal window appears showing:
   - Warning message about not reading objects during processing
   - Progress information
   - Animated progress bar
   - Status updates

4. **Object Buttons Disabled**: All object buttons are disabled during processing to prevent conflicts

5. **Automatic Download**: When complete, the CSV file automatically downloads to your computer

### Backend Process

The backend performs the following steps sequentially:

#### Step 1: List All Objects
```bash
rados -p cephfs_metadata ls
rados -p cephfs_data ls
```
Collects all objects from both pools.

#### Step 2: Find OSDs
```bash
ls -d /var/lib/ceph/osd/ceph-* | grep -o "ceph-[0-9]*" | cut -d- -f2
```
Identifies all OSDs on the node.

#### Step 3: Stop OSDs
```bash
systemctl stop ceph-osd@<id>.service
```
Stops all running OSDs (required for ceph-objectstore-tool).

#### Step 4: Process Each Object
For each object, sequentially:
```bash
ceph-objectstore-tool --data-path /var/lib/ceph/osd/ceph-<id> '<object-id>' dump
```
- Tries each OSD until object is found
- Parses JSON output to extract extent information
- Collects logical and physical offset/length data

#### Step 5: Restart OSDs
```bash
systemctl start ceph-osd@<id>.service
```
Restarts all OSDs that were stopped.

#### Step 6: Generate CSV
Creates a formatted CSV file with the collected data.

## CSV Format

The CSV file follows this structure:

### Object Entry Format

```
--------------------------------------------------------------------------------
                                    200.0000001c
--------------------------------------------------------------------------------
0x0~10000                      | 0x10000~10000          |
--------------------------------------------------------------------------------
0x4F35CF8000~1000              | 0x4F41D1C000~1000      |
--------------------------------------------------------------------------------
0x4F364F9000~1000              | 0x4F41D1D000~1000      |
--------------------------------------------------------------------------------
0x4F37103000~1000              |                        |
--------------------------------------------------------------------------------

(2 empty rows)

--------------------------------------------------------------------------------
                                    200.0000002a
--------------------------------------------------------------------------------
...
```

### Row Descriptions

1. **Row 1**: Object ID (centered, spans all columns)
2. **Row 2**: Logical offsets and lengths in hexadecimal format `0x<offset>~<length>`
3. **Row 3+**: Physical offsets and lengths for each logical extent
   - Each column corresponds to a logical extent from Row 2
   - Multiple physical extents can exist under one logical extent
   - Empty cells indicate no physical extent at that position

### Format Details

- **Hexadecimal notation**: All offsets and lengths use `0x` prefix
- **Separator**: Tilde `~` separates offset from length
- **Column alignment**: Each logical extent gets its own column
- **Row spacing**: 2 empty rows between objects for readability

## Example CSV Content

```csv
"200.00000005"
0x0~10000,0x10000~10000
0x4F35CF8000~1000,0x4F41D1C000~1000
0x4F364F9000~1000,0x4F41D1D000~1000
0x4F37103000~1000,


"200.0000000a"
0x0~20000
0x4F35CF9000~1000
0x4F364FA000~1000
0x4F37104000~1000
0x4F37105000~1000
```

## Important Notes

### Performance Considerations

- **Sequential Processing**: Objects are processed one at a time to avoid conflicts
- **OSD Downtime**: All OSDs on the node are stopped during processing
- **Duration**: Processing time depends on the number of objects (typically 1-2 seconds per object)
- **Large Clusters**: For clusters with thousands of objects, this can take several minutes

### Safety Features

1. **OSD Management**: 
   - Only stops OSDs that are running
   - Always restarts OSDs, even if errors occur
   - Uses try-finally blocks to ensure cleanup

2. **UI Protection**:
   - Disables all object buttons during processing
   - Shows clear warning message
   - Prevents multiple simultaneous operations

3. **Error Handling**:
   - Continues processing even if individual objects fail
   - Logs all errors to console
   - Ensures OSDs are restarted on failure

### Limitations

1. **Single Node**: Only processes objects on the specified node
2. **OSD Downtime**: Cluster performance may be affected while OSDs are stopped
3. **No Progress Updates**: Progress bar shows completion only (no intermediate updates)
4. **Memory Usage**: Large numbers of objects may consume significant memory

## Troubleshooting

### Issue: "No objects found"
**Solution**: Ensure you've fetched objects first and that the pools contain data

### Issue: "No OSD found on this node"
**Solution**: Verify the node is an OSD node with `ls /var/lib/ceph/osd/`

### Issue: Download takes too long
**Solution**: This is normal for large numbers of objects. Wait for completion.

### Issue: OSDs don't restart
**Solution**: Manually restart with `systemctl start ceph-osd@<id>.service`

### Issue: CSV file is empty
**Solution**: Check that objects actually exist in the OSDs on this node

## File Naming

Downloaded files are named:
```
ceph-offset-data-<node-ip>-<date>.csv
```

Example: `ceph-offset-data-192.168.1.100-2026-03-17.csv`

## Use Cases

1. **Storage Analysis**: Understand how objects are distributed across disk
2. **Performance Debugging**: Identify fragmentation patterns
3. **Capacity Planning**: Analyze space utilization
4. **Data Recovery**: Map object locations for recovery operations
5. **Research**: Study Ceph's storage allocation algorithms

## Technical Details

### Data Structure

The backend extracts data from the `onode.extents` field in the object dump:

```json
{
  "onode": {
    "extents": [
      {
        "logical_offset": 0,
        "length": 65536,
        "blob": {
          "extents": [
            {
              "offset": 340205207552,
              "length": 4096
            }
          ]
        }
      }
    ]
  }
}
```

### CSV Generation Algorithm

1. For each object, find maximum number of logical extents
2. Create header row with logical offset~length pairs
3. For each physical extent row:
   - Iterate through logical extents
   - Add physical offset~length if exists
   - Add empty cell if no physical extent at this position
4. Add 2 empty rows between objects

## Best Practices

1. **Off-Peak Hours**: Run during low-traffic periods to minimize impact
2. **Test First**: Try with a small cluster or subset of objects first
3. **Monitor OSDs**: Watch OSD status during and after processing
4. **Backup Data**: Ensure cluster is backed up before running
5. **Single User**: Only one person should run this at a time per node

## Future Enhancements

Potential improvements for future versions:

- Real-time progress updates via WebSocket
- Parallel processing with locking
- Filter by pool or object pattern
- Export to multiple formats (JSON, Excel)
- Resume capability for interrupted operations
- Multi-node support