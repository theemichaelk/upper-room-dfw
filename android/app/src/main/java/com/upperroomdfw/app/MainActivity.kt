package com.upperroomdfw.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.upperroomdfw.app.data.*
import com.upperroomdfw.app.ui.UpperRoomViewModel
import com.upperroomdfw.app.ui.theme.*

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            UpperRoomTheme {
                UpperRoomApp()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UpperRoomApp(vm: UpperRoomViewModel = viewModel()) {
    val snackbarHostState = remember { SnackbarHostState() }
    LaunchedEffect(vm.statusMessage) {
        vm.statusMessage?.let {
            snackbarHostState.showSnackbar(it)
            vm.statusMessage = null
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = SkyDeep,
                    titleContentColor = Color.White
                ),
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Image(
                            painter = painterResource(id = R.drawable.logo_upper_room),
                            contentDescription = "The Upper Room DFW Logo",
                            modifier = Modifier
                                .size(36.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White)
                        )
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text("The Upper Room DFW", fontWeight = FontWeight.Bold, fontSize = 17.sp)
                            Text("Dallas-Fort Worth Faith Directory", fontSize = 11.sp, color = SkyLight)
                        }
                    }
                },
                actions = {
                    IconButton(onClick = { vm.selectedTab = 4 }) {
                        Icon(Icons.Default.Mic, contentDescription = "Voice Assistant", tint = GoldAccent)
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar(containerColor = Color.White) {
                val tabs = listOf(
                    Triple("Discover", Icons.Default.Home, 0),
                    Triple("Directory", Icons.Default.LocationCity, 1),
                    Triple("Events", Icons.Default.VolunteerActivism, 2),
                    Triple("Saved", Icons.Default.Favorite, 3),
                    Triple("Profile", Icons.Default.Person, 4)
                )
                tabs.forEach { (label, icon, idx) ->
                    NavigationBarItem(
                        selected = vm.selectedTab == idx,
                        onClick = { vm.selectedTab = idx },
                        icon = { Icon(icon, contentDescription = label) },
                        label = { Text(label, fontSize = 11.sp) }
                    )
                }
            }
        }
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when (vm.selectedTab) {
                0 -> DiscoverTab(vm)
                1 -> DirectoryTab(vm)
                2 -> EventsPrayerTab(vm)
                3 -> SavedTab(vm)
                4 -> ProfileVoiceTab(vm)
            }
        }
    }

    vm.selectedChurch?.let { church ->
        ChurchDetailDialog(
            church = church,
            isSaved = vm.favoriteIds.contains(church.id),
            onToggleSave = { vm.toggleFavorite(church.id) },
            onPlanVisit = { date, guests, notes -> vm.planVisit(church, date, guests, notes) },
            onDismiss = { vm.selectedChurch = null }
        )
    }
}

@Composable
fun DiscoverTab(vm: UpperRoomViewModel) {
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(Brush.linearGradient(listOf(SkyDeep, SkyPrimary, SkyMedium)))
                    .padding(20.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("EST. 2017 · FREE FOR FAMILIES FOREVER", color = SkyBaby, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Text("Find Your Spiritual Home in DFW", color = Color.White, fontSize = 23.sp, fontWeight = FontWeight.ExtraBold)
                    Text(
                        "Explore verified churches, worship nights, bilingual congregations, youth ministries, and live prayer across North Texas.",
                        color = SkyLight,
                        fontSize = 13.sp
                    )
                    Spacer(Modifier.height(4.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        StatPill("${vm.churches.size}", "Verified")
                        StatPill("16+", "DFW Cities")
                        StatPill("12,840+", "Families")
                        StatPill("4.8 ★", "Rating")
                    }
                }
            }
        }

        item {
            Text("Explore by DFW City", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = SkyDeep)
            Spacer(Modifier.height(8.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(DirectoryLogic.DFW_AREAS.drop(1)) { city ->
                    FilterChip(
                        selected = vm.selectedArea == city,
                        onClick = {
                            vm.selectedArea = city
                            vm.selectedTab = 1
                        },
                        label = { Text(city) }
                    )
                }
            }
        }

        item {
            Text("Featured Churches & Ministries", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = SkyDeep)
        }
        items(vm.churches.take(5)) { church ->
            ChurchCard(
                church = church,
                isSaved = vm.favoriteIds.contains(church.id),
                onOpen = { vm.selectedChurch = church },
                onToggleSave = { vm.toggleFavorite(church.id) }
            )
        }

        item {
            Text("DFW Faith Insights & Resources", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = SkyDeep)
        }
        items(vm.resources) { res ->
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp)) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(res.category.uppercase(), color = GoldAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Text(res.title, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = SkyDeep)
                    Text("${res.speaker} · ${res.duration} · ${res.scripture}", fontSize = 12.sp, color = SlateMuted)
                    Text(res.summary, fontSize = 13.sp, color = SlateText)
                }
            }
        }
    }
}

@Composable
fun StatPill(value: String, label: String) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(Color.White.copy(alpha = 0.14f))
            .padding(horizontal = 10.dp, vertical = 7.dp)
    ) {
        Text(value, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
        Text(label, color = SkyLight, fontSize = 10.sp)
    }
}

@Composable
fun DirectoryTab(vm: UpperRoomViewModel) {
    val list = vm.filteredChurches()
    LazyColumn(
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            OutlinedTextField(
                value = vm.searchQuery,
                onValueChange = { vm.searchQuery = it },
                label = { Text("Search church, city, denomination, style...") },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Spacer(Modifier.height(8.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(DirectoryLogic.DFW_AREAS) { area ->
                    FilterChip(
                        selected = vm.selectedArea == area,
                        onClick = { vm.selectedArea = area },
                        label = { Text(area) }
                    )
                }
            }
            Spacer(Modifier.height(6.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(DirectoryLogic.CATEGORIES) { cat ->
                    FilterChip(
                        selected = vm.selectedCategory == cat,
                        onClick = { vm.selectedCategory = cat },
                        label = { Text(cat) }
                    )
                }
            }
            Spacer(Modifier.height(4.dp))
            Text("Showing ${list.size} verified DFW listings", fontSize = 12.sp, color = SlateMuted)
        }
        items(list, key = { it.id }) { church ->
            ChurchCard(
                church = church,
                isSaved = vm.favoriteIds.contains(church.id),
                onOpen = { vm.selectedChurch = church },
                onToggleSave = { vm.toggleFavorite(church.id) }
            )
        }
    }
}

@Composable
fun ChurchCard(
    church: Church,
    isSaved: Boolean,
    onOpen: () -> Unit,
    onToggleSave: () -> Unit
) {
    Card(
        colors = CardDefaults.cardColors(containerColor = Color.White),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier.fillMaxWidth().clickable { onOpen() }
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    Text(church.name, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = SkyDeep)
                    Text("${church.area} · ${church.denomination} · ★ ${church.rating}", fontSize = 12.sp, color = SlateMuted)
                }
                IconButton(onClick = onToggleSave) {
                    Icon(
                        if (isSaved) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                        contentDescription = "Save",
                        tint = if (isSaved) Color(0xFFE11D48) else SlateMuted
                    )
                }
            }
            if (church.description.isNotBlank()) {
                Text(church.description, fontSize = 13.sp, color = SlateText, maxLines = 2)
            }
            Text("🕒 ${church.times.ifBlank { "Sundays 9:00am & 11:00am" }}", fontSize = 12.sp, color = SkyPrimary, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
fun EventsPrayerTab(vm: UpperRoomViewModel) {
    var subTab by remember { mutableStateOf(0) }
    var prayerText by remember { mutableStateOf("") }
    var prayerArea by remember { mutableStateOf("Dallas") }
    var anon by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = subTab, containerColor = Color.White) {
            Tab(selected = subTab == 0, onClick = { subTab = 0 }, text = { Text("Worship & Events") })
            Tab(selected = subTab == 1, onClick = { subTab = 1 }, text = { Text("DFW Prayer Wall") })
        }
        if (subTab == 0) {
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(vm.events, key = { it.id }) { ev ->
                    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(ev.category.uppercase(), color = SkyPrimary, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Text(ev.title, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = SkyDeep)
                            Text("${ev.churchName} · ${ev.area}", fontSize = 12.sp, color = SlateMuted)
                            Text("📅 ${ev.eventDate} · 🕒 ${ev.eventTime}", fontSize = 12.sp, color = SlateText)
                            Text(ev.description, fontSize = 13.sp, color = SlateText)
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("${ev.rsvpCount} attending", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SlateMuted)
                                Button(onClick = { vm.toggleRsvp(ev.id) }) {
                                    Text(if (ev.rsvped) "✓ Going" else "RSVP Free")
                                }
                            }
                        }
                    }
                }
            }
        } else {
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Share a Prayer Request", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = SkyDeep)
                            OutlinedTextField(
                                value = prayerText,
                                onValueChange = { prayerText = it },
                                label = { Text("How can DFW believers pray with you?") },
                                modifier = Modifier.fillMaxWidth(),
                                minLines = 2
                            )
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = anon, onCheckedChange = { anon = it })
                                Text("Post anonymously", fontSize = 13.sp)
                            }
                            Button(
                                onClick = {
                                    vm.submitPrayer(prayerArea, "Family", prayerText, anon)
                                    prayerText = ""
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("Post to DFW Prayer Wall")
                            }
                        }
                    }
                }
                items(vm.prayers, key = { it.id }) { p ->
                    Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("${p.authorName} · ${p.area} · ${p.category}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SkyPrimary)
                            Text(p.requestText, fontSize = 14.sp, color = SlateText)
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("🙏 ${p.prayCount} prayed", fontSize = 12.sp, color = SlateMuted)
                                OutlinedButton(onClick = { vm.prayFor(p.id) }) {
                                    Text("🙏 I Prayed")
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SavedTab(vm: UpperRoomViewModel) {
    val saved = vm.churches.filter { vm.favoriteIds.contains(it.id) }
    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Text("Saved Churches & Ministries", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = SkyDeep) }
        if (saved.isEmpty()) {
            item { Text("Tap the heart icon on any church in the Directory to save it here.", color = SlateMuted, fontSize = 13.sp) }
        } else {
            items(saved, key = { it.id }) { church ->
                ChurchCard(
                    church = church,
                    isSaved = true,
                    onOpen = { vm.selectedChurch = church },
                    onToggleSave = { vm.toggleFavorite(church.id) }
                )
            }
        }
        item {
            Spacer(Modifier.height(6.dp))
            Text("Planned Sunday Visits", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = SkyDeep)
        }
        if (vm.visits.isEmpty()) {
            item { Text("Open any church listing to plan your Sunday visit.", color = SlateMuted, fontSize = 13.sp) }
        } else {
            items(vm.visits, key = { it.id }) { v ->
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(14.dp)) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(v.churchName, fontWeight = FontWeight.Bold, color = SkyDeep)
                        Text("📅 ${v.visitDate} · 👥 ${v.guests} guest(s) · ${v.churchArea}", fontSize = 12.sp, color = SlateMuted)
                        if (v.notes.isNotBlank()) Text(v.notes, fontSize = 13.sp)
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileVoiceTab(vm: UpperRoomViewModel) {
    var voiceInput by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("member@upperroomdfw.com") }
    var password by remember { mutableStateOf("UpperRoomDFW2026!") }

    LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(Brush.linearGradient(listOf(SkyDeep, SkyPrimary)))
                    .padding(16.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("🎙️ Upper Room Voice Assistant", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    Text("Ask for churches by DFW city or style, explore events, or post a prayer.", color = SkyLight, fontSize = 12.sp)
                    OutlinedTextField(
                        value = voiceInput,
                        onValueChange = { voiceInput = it },
                        placeholder = { Text("e.g., Find bilingual churches in Irving") },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedContainerColor = Color.White,
                            unfocusedContainerColor = Color.White
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        onClick = { vm.runVoiceCommand(voiceInput) },
                        colors = ButtonDefaults.buttonColors(containerColor = GoldAccent, contentColor = SlateText),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Run Voice Command", fontWeight = FontWeight.Bold)
                    }
                    vm.voiceReply?.let { reply ->
                        Text("Response: $reply", color = Color.White, fontSize = 13.sp)
                    }
                }
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (vm.currentUser != null) {
                        Text("Welcome, ${vm.currentUser!!.name}", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = SkyDeep)
                        Text("${vm.currentUser!!.email} · ${vm.currentUser!!.role}", fontSize = 13.sp, color = SlateMuted)
                        OutlinedButton(onClick = { vm.logout() }) { Text("Sign Out") }
                    } else {
                        Text("Member Sign In", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = SkyDeep)
                        OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
                        Button(onClick = { vm.login(email, password) }, modifier = Modifier.fillMaxWidth()) {
                            Text("Sign In to Upper Room DFW")
                        }
                    }
                }
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), shape = RoundedCornerShape(16.dp)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("The Upper Room DFW", fontWeight = FontWeight.Bold, color = SkyDeep)
                    Text("Dallas, TX 76040 · (682) 358-3942 · upperroomdfw.com", fontSize = 12.sp, color = SlateMuted)
                    Text("API: ${BuildConfig.API_BASE_URL} (${if (vm.isOnline) "Connected" else "Offline Cache"})", fontSize = 11.sp, color = SlateMuted)
                }
            }
        }
    }
}

@Composable
fun ChurchDetailDialog(
    church: Church,
    isSaved: Boolean,
    onToggleSave: () -> Unit,
    onPlanVisit: (String, Int, String) -> Unit,
    onDismiss: () -> Unit
) {
    var date by remember { mutableStateOf("2027-01-10") }
    var guests by remember { mutableStateOf("2") }
    var notes by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(church.name, color = SkyDeep, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("${church.area} · ${church.denomination} · ★ ${church.rating}", fontSize = 12.sp, color = SlateMuted)
                Text(church.fullDescription.ifBlank { church.description }, fontSize = 13.sp)
                Text("📍 ${church.address.ifBlank { church.area + ", TX" }}", fontSize = 12.sp)
                Text("🕒 ${church.times.ifBlank { "Sundays 9:00am & 11:00am" }}", fontSize = 12.sp)
                Spacer(Modifier.height(6.dp))
                Text("Plan Your Visit", fontWeight = FontWeight.Bold, color = SkyDeep)
                OutlinedTextField(value = date, onValueChange = { date = it }, label = { Text("Sunday Date") }, singleLine = true)
                OutlinedTextField(value = guests, onValueChange = { guests = it }, label = { Text("Guests") }, singleLine = true)
                OutlinedTextField(value = notes, onValueChange = { notes = it }, label = { Text("Notes for pastor") }, singleLine = true)
            }
        },
        confirmButton = {
            Button(onClick = { onPlanVisit(date, guests.toIntOrNull() ?: 1, notes) }) {
                Text("Confirm Visit")
            }
        },
        dismissButton = {
            Row {
                TextButton(onClick = onToggleSave) { Text(if (isSaved) "Unsave" else "Save") }
                TextButton(onClick = onDismiss) { Text("Close") }
            }
        }
    )
}
