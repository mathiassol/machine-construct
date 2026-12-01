$ErrorActionPreference = 'SilentlyContinue'
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$bb = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$cs = Get-CimInstance Win32_ComputerSystem
$en = Get-CimInstance Win32_SystemEnclosure | Select-Object -First 1
$arr = Get-CimInstance Win32_PhysicalMemoryArray | Select-Object -First 1
$types = @{ 20 = 'DDR'; 21 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4'; 30 = 'LPDDR4'; 34 = 'DDR5'; 35 = 'LPDDR5' }
$mods = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object {
    @{
      vendor = [string]$_.Manufacturer
      part = ([string]$_.PartNumber).Trim()
      bytes = [int64]$_.Capacity
      speed = [int]$_.Speed
      type = $types[[int]$_.SMBIOSMemoryType]
      formFactor = $(if ($_.FormFactor -eq 12) { 'SODIMM' } else { 'DIMM' })
    }
  })
$laptopTypes = 8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32
$serverTypes = 17, 23, 28
$chassis = 'desktop'
if ($cs.PCSystemType -eq 2 -or ($en.ChassisTypes | Where-Object { $laptopTypes -contains $_ })) { $chassis = 'laptop' }
elseif ($en.ChassisTypes | Where-Object { $serverTypes -contains $_ }) { $chassis = 'server' }
$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = [string]$_.Name; pnp = [string]$_.PNPDeviceID } })
$disks = @(Get-PhysicalDisk | ForEach-Object { @{ model = [string]$_.FriendlyName; bytes = [int64]$_.Size; media = [string]$_.MediaType; bus = [string]$_.BusType } })
@{
  platform = 'windows'
  os = [string](Get-CimInstance Win32_OperatingSystem).Caption
  cpu = @{ name = [string]$cpu.Name; cores = [int]$cpu.NumberOfCores; threads = [int]$cpu.NumberOfLogicalProcessors; maxMhz = [int]$cpu.MaxClockSpeed; socket = [string]$cpu.SocketDesignation }
  board = @{ vendor = [string]$bb.Manufacturer; product = [string]$bb.Product }
  system = @{ vendor = [string]$cs.Manufacturer; model = [string]$cs.Model; chassis = $chassis; totalMemBytes = [int64]$cs.TotalPhysicalMemory }
  memory = @{ slots = [int]$arr.MemoryDevices; modules = $mods }
  gpus = $gpus
  disks = $disks
} | ConvertTo-Json -Depth 5 -Compress
