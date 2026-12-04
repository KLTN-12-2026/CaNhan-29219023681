import nova.Session

Session.test('03_Builder') { p ->
    p.go('/pc-builder')
    p.click('.p6-btn-select')
    p.click('.p6-cand-pick-btn:not([disabled])')
    p.el('.p6-selected-item')
    assert p.el('.p6-summary-total').text.replaceAll(/[^0-9]/,'').toLong() > 0
    p.click('.p6-btn-remove')
    p.until { p.el('.p6-summary-total').text.replaceAll(/[^0-9]/,'') == '0' }
}
