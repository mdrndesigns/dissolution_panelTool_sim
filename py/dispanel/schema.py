"""Short helpers for control schemas (same keys as controlGUI's schema items)."""


def sl(key, label, lo, hi, step, group, value, **kw):
    return dict(key=key, type="slider", label=label, min=lo, max=hi, step=step, group=group, value=value, **kw)


def seg(key, label, options, group, value, **kw):
    return dict(key=key, type="seg", label=label, options=options, group=group, value=value, **kw)


def tog(key, label, group, value, **kw):
    return dict(key=key, type="toggle", label=label, group=group, value=value, **kw)


def sel(key, label, options, group, value, **kw):
    return dict(key=key, type="select", label=label, options=options, group=group, value=value, **kw)


def num(key, label, lo, hi, step, group, value, **kw):
    return dict(key=key, type="number", label=label, min=lo, max=hi, step=step, group=group, value=value, **kw)


def fam(items, family):
    for it in items:
        it["family"] = family
    return items
