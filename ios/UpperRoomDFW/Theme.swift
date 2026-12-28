import SwiftUI

enum UpperRoomTheme {
    static let skyDeep = Color(red: 12/255, green: 74/255, blue: 110/255)
    static let primary = Color(red: 3/255, green: 105/255, blue: 161/255)
    static let skyMedium = Color(red: 2/255, green: 132/255, blue: 199/255)
    static let skyBaby = Color(red: 56/255, green: 189/255, blue: 248/255)
    static let skyLight = Color(red: 224/255, green: 242/255, blue: 254/255)
    static let goldAccent = Color(red: 245/255, green: 158/255, blue: 11/255)
    static let surfaceBg = Color(red: 248/255, green: 250/255, blue: 252/255)

    static let heroGradient = LinearGradient(
        colors: [skyDeep, primary, skyMedium],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
}
