package com.tensei.ytxtube

import android.annotation.SuppressLint
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.AccountCircle
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.launch

private const val SIGN_IN_URL =
    "https://accounts.google.com/ServiceLogin?service=youtube&hl=en&prompt=select_account" +
        "&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Dm%26hl%3Den%26next%3D%252F"






// TV: D-pad arrows only scroll a WebView page; remap them to Tab / Shift+Tab so focus
// moves between fields, links, buttons and into iframes. Center acts as Enter.
private class TvWebView(context: android.content.Context) : WebView(context) {
    override fun dispatchKeyEvent(e: android.view.KeyEvent): Boolean {
        val (code, meta) = when (e.keyCode) {
            android.view.KeyEvent.KEYCODE_DPAD_DOWN, android.view.KeyEvent.KEYCODE_DPAD_RIGHT ->
                android.view.KeyEvent.KEYCODE_TAB to 0
            android.view.KeyEvent.KEYCODE_DPAD_UP, android.view.KeyEvent.KEYCODE_DPAD_LEFT ->
                android.view.KeyEvent.KEYCODE_TAB to android.view.KeyEvent.META_SHIFT_ON
            android.view.KeyEvent.KEYCODE_DPAD_CENTER -> android.view.KeyEvent.KEYCODE_ENTER to 0
            else -> return super.dispatchKeyEvent(e)
        }
        return super.dispatchKeyEvent(
            android.view.KeyEvent(e.downTime, e.eventTime, e.action, code, e.repeatCount, meta)
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun SignInScreen(onDone: () -> Unit, onCancel: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val scope = rememberCoroutineScope()
    var finishing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var finishingSlow by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(finishing) {
        finishingSlow = false
        if (finishing) {
            kotlinx.coroutines.delay(15_000)
            finishingSlow = true
        }
    }

    Column(Modifier.fillMaxSize().background(c.surface).statusBarsPadding().navigationBarsPadding()) {
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier
                    .size(42.dp)
                    .clip(CircleShape)
                    .background(c.surfaceContainerHigh)
                    .pressable(onClick = onCancel),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Rounded.Close, "Cancel", tint = c.onSurface)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    "Sign in with Google",
                    fontFamily = RoundedHeavy,
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                )
                Spacer(Modifier.height(2.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        Icons.Rounded.Lock,
                        null,
                        tint = c.primary,
                        modifier = Modifier.size(12.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        "Your credentials are never stored anywhere • Direct, encrypted sign-in",
                        color = c.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        Box(Modifier.weight(1f)) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    val cookies = CookieManager.getInstance()
                    cookies.removeAllCookies(null)
                    cookies.removeSessionCookies(null)
                    cookies.flush()
                    runCatching { android.webkit.WebStorage.getInstance().deleteAllData() }

                    (if (TvMode.isTv) TvWebView(context) else WebView(context)).apply {
                        clearCache(true)
                        clearFormData()
                        clearHistory()
                        cookies.setAcceptCookie(true)
                        cookies.setAcceptThirdPartyCookies(this, true)
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.userAgentString = WebSettings.getDefaultUserAgent(context).replace("; wv", "")
                        // TV: the WebView never gets focus on its own, so the remote stays on the screen behind it.
                        // Focused, the WebView's own D-pad navigation moves between the email box, links and buttons.
                        if (TvMode.isTv) {
                            isFocusable = true
                            isFocusableInTouchMode = true
                            post { requestFocus() }
                        }

                        fun checkSignIn(view: WebView, url: String) {
                            if (finishing) return
                            val c1 = cookies.getCookie("https://www.youtube.com").orEmpty()
                            val c2 = cookies.getCookie("https://m.youtube.com").orEmpty()
                            val c3 = cookies.getCookie("https://youtube.com").orEmpty()
                            val c4 = cookies.getCookie("https://accounts.google.com").orEmpty()
                            val c5 = if (url.isNotEmpty()) cookies.getCookie(url).orEmpty() else ""
                            val header = listOf(c1, c2, c3, c4, c5).filter { it.isNotBlank() }.joinToString("; ")
                            if (!Account.looksSignedIn(header)) return
                            if (!url.contains("youtube.com") && !header.contains("LOGIN_INFO") && !header.contains("SAPISID")) return
                            finishing = true
                            view.evaluateJavascript(
                                """(function(){ try { var m = document.body.innerText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/); return m ? m[0] : ''; } catch(e){ return ''; } })()"""
                            ) { jsEmail ->
                                val cleanEmail = jsEmail?.replace("\"", "")?.trim()?.takeIf { it.contains("@") && it.length > 5 }
                                scope.launch {
                                    // Never sit on "Finishing sign-in…" forever (#41):
                                    // the profile fetch used to hang this screen
                                    // when YouTube was slow to answer.
                                    val result = kotlinx.coroutines.withTimeoutOrNull(25_000) {
                                        runCatching { Account.completeSignIn(header, cleanEmail) }
                                    }
                                    when {
                                        result == null -> {
                                            finishing = false
                                            error = "Sign-in took too long. Check your connection and try again."
                                        }
                                        result.isSuccess -> {
                                            cookies.flush()
                                            onDone()
                                        }
                                        else -> {
                                            finishing = false
                                            error = "Signed in, but YouTube didn't answer. Check your connection and try again."
                                        }
                                    }
                                }
                            }
                        }

                        webViewClient = object : WebViewClient() {
                            override fun onPageFinished(view: WebView, url: String) {
                                checkSignIn(view, url)
                            }
                            // NOTE (#41): do NOT check from doUpdateVisitedHistory.
                            // It fires on mid-login redirects (before 2-Step
                            // Verification), when session cookies already exist —
                            // triggering "finishing" there covered the WebView
                            // with an overlay and made the challenge impossible
                            // to complete, which looked like a permanent hang.
                        }
                        loadUrl(SIGN_IN_URL)
                    }
                },
            )
            if (finishing || error != null) {
                Column(
                    Modifier.fillMaxSize().background(c.surface).padding(32.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
                ) {
                    if (error == null) {
                        CircularProgressIndicator(color = c.primary, strokeWidth = 4.dp, modifier = Modifier.size(36.dp))
                        Spacer(Modifier.height(16.dp))
                        Text("Finishing sign-in…", fontWeight = FontWeight.Bold)
                        if (finishingSlow) {
                            Spacer(Modifier.height(16.dp))
                            Text("This is taking longer than usual.", color = c.onSurfaceVariant, fontSize = 13.sp)
                            Spacer(Modifier.height(12.dp))
                            PillButton("Cancel", onCancel)
                        }
                    } else {
                        Text(error.orEmpty(), textAlign = TextAlign.Center, color = c.onSurfaceVariant)
                        Spacer(Modifier.height(16.dp))
                        PillButton("Close", onCancel)
                    }
                }
            }
        }
    }
}


@Composable
fun HeaderActions(onSearch: () -> Unit, onAccount: () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        CircleAction(Icons.Rounded.Search, "Search", onSearch)
        AccountAction(onAccount)
    }
}


@Composable
fun AccountAction(onClick: () -> Unit) {
    val profile = Account.profile
    val c = MaterialTheme.colorScheme
    val backdrop = LocalGlassBackdrop.current
    val glass = if (backdrop != null) {
        Modifier.liquidGlass(
            backdrop,
            glassSpec(
                shape = CircleShape,
                tint = c.surfaceContainerHighest.copy(alpha = 0.46f),
                blur = 20.dp,
                refractionHeight = 12.dp,
                refractionAmount = 18.dp,
            ),
        )
    } else {
        Modifier.background(c.surfaceContainerHigh)
    }
    if (profile == null) {
        Box(
            Modifier.size(42.dp).pressable(onClick = onClick).clip(CircleShape).then(glass),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Rounded.AccountCircle, "Sign in", tint = c.onSurface, modifier = Modifier.size(23.dp))
        }
    } else {
        Box(
            Modifier.size(46.dp).pressable(onClick = onClick).clip(CircleShape).then(glass).padding(4.dp),
            contentAlignment = Alignment.Center,
        ) {
            ChannelAvatar(profile.avatar, profile.name, size = 38)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AccountSheet(onSignIn: () -> Unit, onSignedOut: () -> Unit, onDismiss: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val profile = Account.profile
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = c.surfaceContainerLow,
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (profile == null) {
                Text("Your YouTube, without the ads", fontFamily = RoundedHeavy, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, textAlign = TextAlign.Center)
                Spacer(Modifier.height(8.dp))
                Text(
                    "Sign in to get your recommendations, subscriptions, history and playlists. " +
                        "Likes, subscribes, Watch later and watch history sync back to your account.\n\n" +
                        "Google treats unofficial apps as against its terms and can suspend accounts that use them. " +
                        "A secondary Google account keeps that risk away from your main one.",
                    color = c.onSurfaceVariant, fontSize = 14.sp, lineHeight = 20.sp, textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(20.dp))
                PillButton("Sign in with Google", { onDismiss(); onSignIn() })
            } else {
                ChannelAvatar(profile.avatar, profile.name, size = 72)
                Spacer(Modifier.height(12.dp))
                Text(profile.name, fontFamily = RoundedHeavy, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp)
                profile.handle?.let { Text(it, color = c.onSurfaceVariant, fontSize = 14.sp) }
                // Switch between channels of this Google account (#36).
                val scope = rememberCoroutineScope()
                androidx.compose.runtime.LaunchedEffect(profile.name) {
                    scope.launch { runCatching { Account.refreshIdentities() } }
                }
                if (Account.identities.size > 1) {
                    Spacer(Modifier.height(18.dp))
                    Text("Switch channel", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = c.onSurfaceVariant)
                    Spacer(Modifier.height(8.dp))
                    Account.identities.forEach { identity ->
                        val active = Account.activePageId == identity.pageId || (Account.activePageId == null && identity.selected)
                        Row(
                            Modifier.fillMaxWidth().pressable {
                                Account.switchIdentity(identity.pageId)
                                onSignedOut()
                                onDismiss()
                            }.padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ChannelAvatar(identity.avatar, identity.name, size = 36)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(identity.name, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                identity.handle?.let { Text(it, color = c.onSurfaceVariant, fontSize = 12.sp, maxLines = 1) }
                            }
                            if (active) Text("Active", color = c.primary, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                    }
                }
                Spacer(Modifier.height(20.dp))
                PillButton("Sign out", { Account.signOut(); onSignedOut(); onDismiss() }, Icons.AutoMirrored.Rounded.Logout)
            }

            Spacer(Modifier.height(28.dp))
            Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(c.surfaceContainer).padding(18.dp)) {
                AppearanceSettings()
            }
            Spacer(Modifier.height(12.dp))
            Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(c.surfaceContainer).padding(18.dp)) {
                SponsorBlockSettings()
            }
        }
    }
}
