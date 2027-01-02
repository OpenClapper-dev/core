package org.openclapper.passkeys

import android.os.Build
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.SignalAllAcceptedCredentialIdsRequest
import androidx.credentials.SignalUnknownCredentialRequest
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import androidx.credentials.exceptions.domerrors.InvalidStateError
import androidx.credentials.exceptions.publickeycredential.CreatePublicKeyCredentialDomException
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Passkeys through Android's Credential Manager (#544). It hands the server's options on as they came (WebAuthn's JSON) and the
 * answer back; the sheet is Android's, and the server checks everything. Android itself puts the app's identity into the
 * answer (`android:apk-key-hash:…`) and refuses an app the address of the options does not name in its assetlinks.json.
 *
 * Codes: PASSKEY_CANCELLED the person closed the sheet, PASSKEY_NONE there is none at hand, PASSKEY_THERE this phone has one of
 * the account already, PASSKEY_FAILED anything else (the message says what, for the log).
 */
class PasskeysModule : Module() {
  private val manager by lazy { CredentialManager.create(appContext.reactContext!!) }

  override fun definition() = ModuleDefinition {
    Name("Passkeys")

    // Credential Manager has passkeys from Android 9.
    Function("available") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.P }

    AsyncFunction("create") Coroutine { options: String ->
      try {
        val made = manager.createCredential(appContext.throwingActivity, CreatePublicKeyCredentialRequest(options))
        (made as CreatePublicKeyCredentialResponse).registrationResponseJson
      } catch (e: CreateCredentialCancellationException) {
        throw CodedException("PASSKEY_CANCELLED", "closed", e)
      } catch (e: CreateCredentialException) {
        val there = e is CreatePublicKeyCredentialDomException && e.domError is InvalidStateError
        throw CodedException(if (there) "PASSKEY_THERE" else "PASSKEY_FAILED", "${e.type}: ${e.errorMessage}", e)
      }
    }

    // `quiet`: only what is at hand on this phone, and no sheet when there is nothing.
    AsyncFunction("get") Coroutine { options: String, quiet: Boolean ->
      try {
        val request = GetCredentialRequest(listOf(GetPublicKeyCredentialOption(options)), preferImmediatelyAvailableCredentials = quiet)
        (manager.getCredential(appContext.throwingActivity, request).credential as PublicKeyCredential).authenticationResponseJson
      } catch (e: GetCredentialCancellationException) {
        throw CodedException("PASSKEY_CANCELLED", "closed", e)
      } catch (e: NoCredentialException) {
        throw CodedException("PASSKEY_NONE", "none at hand", e)
      } catch (e: GetCredentialException) {
        throw CodedException("PASSKEY_FAILED", "${e.type}: ${e.errorMessage}", e)
      }
    }

    // Tells the password manager that one is gone, or which ones are left (Android 15 and later).
    AsyncFunction("signal") Coroutine { kind: String, options: String ->
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
        manager.signalCredentialState(if (kind == "unknown") SignalUnknownCredentialRequest(options) else SignalAllAcceptedCredentialIdsRequest(options))
      }
      Unit
    }
  }
}
