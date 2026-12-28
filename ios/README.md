# The Upper Room DFW — Native iOS App (SwiftUI)

Complete native SwiftUI app for **The Upper Room DFW** (`upperroomdfw.com`) targeting iOS 16+.

## Features
- Real Upper Room DFW brand assets in `UpperRoomDFW/Assets.xcassets` (`AppIcon` 1024x1024 and `BrandLogo`)
- 5-Tab SwiftUI Navigation: Discover, DFW Directory (searchable + city filters), Events & DFW Prayer Wall, Saved Churches, Profile & Voice Assistant
- Wired to `https://api.upperroomdfw.com` (configurable via `Info.plist` -> `API_BASE_URL`) with offline fallback data

## Build in Xcode
1. Open Xcode on macOS -> File -> New -> Project -> iOS App (`UpperRoomDFW`, Bundle ID `com.upperroomdfw.app`, SwiftUI).
2. Add all files from `ios/UpperRoomDFW/` (including `Assets.xcassets` and `Info.plist`) into the target.
3. Build & Run on Simulator or iOS device (`Cmd+R`).
