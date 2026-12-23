import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class PhoneSignInScreen extends StatefulWidget {
  const PhoneSignInScreen({super.key});

  @override
  State<PhoneSignInScreen> createState() => _PhoneSignInScreenState();
}

class _PhoneSignInScreenState extends State<PhoneSignInScreen> {
  final _phone = TextEditingController();
  final _otp = TextEditingController();
  bool _codeSent = false;
  bool _busy = false;
  String? _message;

  Future<void> _sendCode() async {
    final phone = _phone.text.trim();
    if (!RegExp(r'^\+[1-9]\d{7,14}$').hasMatch(phone)) {
      setState(() => _message = 'أدخل الرقم بالصيغة الدولية، مثال: +9647xxxxxxxxx');
      return;
    }
    setState(() { _busy = true; _message = null; });
    try {
      await Supabase.instance.client.auth.signInWithOtp(phone: phone);
      setState(() { _codeSent = true; _message = 'أرسلنا رمز التحقق إلى هاتفك.'; });
    } on AuthException catch (e) {
      setState(() => _message = e.message);
    } catch (_) {
      setState(() => _message = 'تعذر إرسال الرمز. تحقق من الاتصال وحاول مجدداً.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verifyCode() async {
    setState(() { _busy = true; _message = null; });
    try {
      await Supabase.instance.client.auth.verifyOTP(
        phone: _phone.text.trim(),
        token: _otp.text.trim(),
        type: OtpType.sms,
      );
    } on AuthException catch (e) {
      setState(() => _message = e.message);
    } catch (_) {
      setState(() => _message = 'رمز التحقق غير صالح أو انتهت صلاحيته.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  void dispose() { _phone.dispose(); _otp.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Icon(Icons.shopping_bag_rounded, size: 76, color: Color(0xFF1E40AF)),
                  const SizedBox(height: 12),
                  const Text('كلشي يمك', textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 30, fontWeight: FontWeight.w900)),
                  const SizedBox(height: 8),
                  const Text('سوقك وخدماتك المحلية في مكان واحد',
                    textAlign: TextAlign.center, style: TextStyle(color: Colors.blueGrey)),
                  const SizedBox(height: 32),
                  TextField(
                    controller: _phone,
                    keyboardType: TextInputType.phone,
                    textDirection: TextDirection.ltr,
                    decoration: const InputDecoration(
                      labelText: 'رقم الهاتف مع رمز الدولة',
                      hintText: '+9647xxxxxxxxx',
                      border: OutlineInputBorder(),
                      prefixIcon: Icon(Icons.phone_android),
                    ),
                  ),
                  if (_codeSent) ...[
                    const SizedBox(height: 14),
                    TextField(
                      controller: _otp,
                      keyboardType: TextInputType.number,
                      textDirection: TextDirection.ltr,
                      decoration: const InputDecoration(
                        labelText: 'رمز التحقق',
                        border: OutlineInputBorder(),
                        prefixIcon: Icon(Icons.verified_user_outlined),
                      ),
                    ),
                  ],
                  const SizedBox(height: 18),
                  FilledButton(
                    onPressed: _busy ? null : (_codeSent ? _verifyCode : _sendCode),
                    child: Padding(
                      padding: const EdgeInsets.all(13),
                      child: Text(_busy ? 'يرجى الانتظار...' : (_codeSent ? 'تأكيد الرمز والدخول' : 'إرسال رمز التحقق')),
                    ),
                  ),
                  if (_message != null) ...[
                    const SizedBox(height: 12),
                    Text(_message!, textAlign: TextAlign.center,
                      style: const TextStyle(color: Color(0xFF475569))),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
