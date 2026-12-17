from fastapi import APIRouter
from app.api.v1.endpoints import (
    admin,
    auth,
    bookings,
    courts,
    facilities,
    health,
    holidays,
    pricing_rules,
    reviews,
    services,
    team_posts,
    users,
    wallets,
)

api_router = APIRouter()
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(auth.router, prefix="/auth", tags=["Auth"])
api_router.include_router(users.router, tags=["Users"])
api_router.include_router(facilities.router, tags=["Facilities"])
api_router.include_router(courts.router, tags=["Courts"])
api_router.include_router(services.router, tags=["Services"])
api_router.include_router(pricing_rules.router, tags=["Pricing Rules"])
api_router.include_router(holidays.router, tags=["Holidays"])
api_router.include_router(bookings.router, tags=["Bookings"])
api_router.include_router(wallets.router, tags=["Wallets"])
api_router.include_router(reviews.router, tags=["Reviews"])
api_router.include_router(team_posts.router, tags=["Team Posts"])
api_router.include_router(admin.router, tags=["Admin"])
