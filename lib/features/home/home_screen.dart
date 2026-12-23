import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _tab = 0;
  late Future<List<Map<String, dynamic>>> _categories;

  @override
  void initState() {
    super.initState();
    _categories = _loadCategories();
  }

  Future<List<Map<String, dynamic>>> _loadCategories() async {
    final rows = await Supabase.instance.client
        .from('categories')
        .select('id,name_ar,slug,icon_key,image_path')
        .isFilter('parent_id', null)
        .eq('is_active', true)
        .order('sort_order');
    return List<Map<String, dynamic>>.from(rows);
  }

  IconData _iconFor(String? key) => switch (key) {
    'warehouse' => Icons.warehouse_outlined,
    'store' => Icons.storefront_outlined,
    'briefcase-business' => Icons.business_center_outlined,
    'heart-pulse' => Icons.medical_services_outlined,
    'graduation-cap' => Icons.school_outlined,
    'volleyball' => Icons.sports_volleyball_outlined,
    'truck' => Icons.local_shipping_outlined,
    _ => Icons.category_outlined,
  };

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('كلشي يمك', style: TextStyle(fontWeight: FontWeight.w900)),
        actions: [
          IconButton(
            tooltip: 'تسجيل الخروج',
            onPressed: () => Supabase.instance.client.auth.signOut(),
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: IndexedStack(
        index: _tab,
        children: [
          _homeContent(),
          const Center(child: Text('الأقسام')),
          const Center(child: Text('طلباتي')),
          const Center(child: Text('حجوزاتي')),
          const Center(child: Text('حسابي')),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tab,
        onDestinationSelected: (v) => setState(() => _tab = v),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), label: 'الرئيسية'),
          NavigationDestination(icon: Icon(Icons.grid_view_rounded), label: 'الأقسام'),
          NavigationDestination(icon: Icon(Icons.receipt_long_outlined), label: 'طلباتي'),
          NavigationDestination(icon: Icon(Icons.calendar_month_outlined), label: 'حجوزاتي'),
          NavigationDestination(icon: Icon(Icons.person_outline), label: 'حسابي'),
        ],
      ),
    );
  }

  Widget _homeContent() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        TextField(
          decoration: InputDecoration(
            hintText: 'ابحث عن متجر أو خدمة أو منتج',
            prefixIcon: const Icon(Icons.search),
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
          ),
        ),
        const SizedBox(height: 18),
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            gradient: const LinearGradient(colors: [Color(0xFF1E40AF), Color(0xFF0F766E)]),
            borderRadius: BorderRadius.circular(20),
          ),
          child: const Text('كل احتياجاتك وخدمات منطقتك في مكان واحد',
            style: TextStyle(color: Colors.white, fontSize: 19, fontWeight: FontWeight.bold)),
        ),
        const SizedBox(height: 22),
        const Text('الأقسام الرئيسية', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
        const SizedBox(height: 12),
        FutureBuilder<List<Map<String, dynamic>>>(
          future: _categories,
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: Padding(padding: EdgeInsets.all(28), child: CircularProgressIndicator()));
            }
            if (snapshot.hasError) {
              return const Text('تعذر تحميل الأقسام. تحقق من الاتصال ثم أعد المحاولة.');
            }
            final items = snapshot.data ?? [];
            if (items.isEmpty) return const Text('لا توجد أقسام متاحة حالياً.');
            return GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: items.length,
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2, mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 1.35),
              itemBuilder: (context, index) {
                final item = items[index];
                return Card(
                  child: InkWell(
                    borderRadius: BorderRadius.circular(18),
                    onTap: () {},
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        Icon(_iconFor(item['icon_key'] as String?), size: 34, color: const Color(0xFF1E40AF)),
                        const SizedBox(height: 8),
                        Text(item['name_ar'] as String, textAlign: TextAlign.center,
                          style: const TextStyle(fontWeight: FontWeight.w800)),
                      ]),
                    ),
                  ),
                );
              },
            );
          },
        ),
        const SizedBox(height: 22),
        const Text('المنشورات والعروض', style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        const Text('ستظهر منشورات الأنشطة هنا بعد تنفيذ المرحلة الثانية.',
          style: TextStyle(color: Colors.blueGrey)),
      ],
    );
  }
}
