import nova.Session

Session.test('06_Staff') { p ->
    p.login('staff')
    p.go('/staff/orders')
    p.button('Tiếp nhận đơn mới')
    p.text('#stf-create-order-title','Tiếp nhận')
    p.go('/staff/support')
    p.el('.uc10-col-list input')
}
