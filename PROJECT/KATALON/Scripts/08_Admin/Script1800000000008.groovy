import nova.Session

Session.test('08_Admin') { p ->
    p.login('admin')
    p.go('/admin/users')
    p.text('h2','Quản lý Người dùng')
    p.fill('input[placeholder^="Tìm theo Họ tên"]','customer@pcstore.vn')
    p.text('table','customer@pcstore.vn')
    p.go('/admin/system')
    p.text('h2','Giám sát Log')
    p.button('Thanh toán & giao hàng')
    p.text('h4','Chuyển khoản VietQR · Đã bật')
    assert !p.el('body').text.toLowerCase().contains('momo')
}
